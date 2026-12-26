(() => {
  const SETTINGS_CACHE_KEY = "smartEdgeDarkModeSettingsCache";
  const ACTIVE_ATTRIBUTE = "data-smart-edge-dark-mode";
  const PRESERVE_ATTRIBUTE = "data-sedm-preserve";
  const BORDER_ATTRIBUTE = "data-sedm-border";
  const BACKGROUND_ATTRIBUTE = "data-sedm-background";
  const TEXT_CONTRAST_ATTRIBUTE = "data-sedm-text-contrast";
  const INTERACTIVE_CONTENT_SELECTOR = [
    "button",
    "a[href]",
    "input",
    "select",
    "textarea",
    '[role="button"]',
    '[role="menu"]',
    '[role="menuitem"]',
    '[role="tab"]',
    '[role="toolbar"]',
    '[role="navigation"]',
    "[tabindex]"
  ].join(", ");
  const APP_SHELL_CONTROL_SELECTOR = [
    "button",
    "input",
    "select",
    "textarea",
    '[role="button"]',
    '[role="menu"]',
    '[role="menuitem"]',
    '[role="tab"]',
    '[role="toolbar"]',
    '[role="navigation"]',
    "[tabindex]"
  ].join(", ");
  const SEMANTIC_SHELL_SELECTOR = 'header, nav, footer, [role="banner"]';
  const PROTECTION_SELECTOR = `[${PRESERVE_ATTRIBUTE}], [${BORDER_ATTRIBUTE}], [${BACKGROUND_ATTRIBUTE}], [${TEXT_CONTRAST_ATTRIBUTE}]`;
  const ACTIVE_PROTECTION_SELECTOR = `[${PRESERVE_ATTRIBUTE}="on"], [${BACKGROUND_ATTRIBUTE}="on"]`;
  const SKIP_SUBTREE_TAGS = new Set([
    "IMG",
    "VIDEO",
    "PICTURE",
    "CANVAS",
    "SVG",
    "IFRAME",
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEMPLATE"
  ]);
  const BORDER_SIDES = ["Top", "Right", "Bottom", "Left"];
  const DARK_ATTR_VALUE_PATTERN = /\b(dark|night|black)\b/i;
  const DARK_THEME_CLASS_PATTERN = /^(?:(?:theme|is|has|mode|color[-_]scheme)[-_]+)?(?:dark|night)(?:[-_]*(?:mode|theme|active|enabled|on|selected))*$/i;
  const URL_FUNC_PATTERN = /\burl\(/i;
  const THEME_ATTRIBUTES = [
    "class",
    "style",
    "data-theme",
    "data-color-mode",
    "data-bs-theme",
    "data-darkreader-mode"
  ];
  const VISUAL_SCAN_MAX_ELEMENTS = 80;
  const VISUAL_SCAN_MAX_DURATION_MS = 4;
  const MIXED_BACKGROUND_IMAGE_MAX_SIZE = 160;
  const LARGE_INTERACTIVE_REGION_MIN_CONTROLS = 8;
  let root = document.documentElement;
  let settings = null;
  let observer = null;
  let bodyObserver = null;
  let scheduleTimer = null;
  let applyFrame = null;
  let visualScanQueue = [];
  let visualScanCurrent = null;
  let visualScanScheduled = false;
  let visualScanHandle = null;
  let visualScanHandleType = null;
  let visualScanNeedsShellRecheck = false;
  let visualScanPromise = Promise.resolve();
  let resolveVisualScan = null;
  let visualProtectionsInitialized = false;
  let shouldApplyDarkMode = false;
  let nativeDarkDetectionDirty = true;
  let lastBackgroundNeedsWrapperCheck = true;
  let cachedNativeDark = false;
  let lastStatus = null;
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function getRootElement() {
    root = root || document.documentElement;
    return root;
  }

  function cleanSettings(value) {
    return SmartEdgeDarkMode.normalizeSettings(value);
  }

  function getHostnameOverride() {
    if (!settings || !Object.prototype.hasOwnProperty.call(settings.overrides, location.hostname)) {
      return null;
    }
    return settings.overrides[location.hostname];
  }

  function hasDarkMarker(element) {
    if (!element) {
      return false;
    }

    // YouTube and a few other applications use a boolean `dark` attribute on
    // the document root instead of a data-theme value.
    if (element.hasAttribute("dark")) {
      return true;
    }

    for (const name of ["data-theme", "data-color-mode", "data-bs-theme"]) {
      const value = element.getAttribute(name);
      if (value && DARK_ATTR_VALUE_PATTERN.test(value)) {
        return true;
      }
    }

    if (element.hasAttribute("data-darkreader-mode")) {
      return true;
    }

    const classValue = typeof element.className === "string"
      ? element.className
      : element.getAttribute("class") || "";
    return classValue
      ? classValue.split(/\s+/).some(className => DARK_THEME_CLASS_PATTERN.test(className))
      : false;
  }

  function compositeBackground(foreground, background) {
    const alpha = foreground.alpha + background.alpha * (1 - foreground.alpha);
    if (alpha <= 0) {
      return null;
    }

    const inverseAlpha = 1 - foreground.alpha;
    const r = (foreground.rgb[0] * foreground.alpha + background.rgb[0] * background.alpha * inverseAlpha) / alpha;
    const g = (foreground.rgb[1] * foreground.alpha + background.rgb[1] * background.alpha * inverseAlpha) / alpha;
    const b = (foreground.rgb[2] * foreground.alpha + background.rgb[2] * background.alpha * inverseAlpha) / alpha;
    return getColorDetails(`rgba(${r}, ${g}, ${b}, ${alpha})`);
  }

  function getBackgroundState(elements) {
    let background = null;
    const body = document.body;

    for (const element of elements) {
      try {
        const style = getComputedStyle(element);
        if (style.backgroundImage && style.backgroundImage !== "none") {
          lastBackgroundNeedsWrapperCheck = true;
          return null;
        }

        const layer = getColorDetails(style.backgroundColor);
        if (!layer) {
          continue;
        }
        background = background
          ? compositeBackground(layer, background)
          : layer;
      } catch {
        // Keep checking remaining elements and fall back to wrapper sampling.
      }
    }

    if (background && background.alpha >= 0.65) {
      lastBackgroundNeedsWrapperCheck = false;
      if (background.luminance >= 0.55) {
        return "light";
      }
      if (background.luminance < 0.18) {
        // A dark root/body background alone is not proof of a native dark
        // theme. Some browsers expose a dark UA canvas while the page still
        // uses dark text; require readable light foreground content before
        // allowing the extension to skip inversion.
        return hasLightForegroundText(body || getRootElement()) ? "dark" : null;
      }
      return null;
    }

    lastBackgroundNeedsWrapperCheck = true;
    if (typeof document.elementsFromPoint !== "function") {
      return null;
    }

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    if (!body || viewportWidth <= 0 || viewportHeight <= 0) {
      return null;
    }

    const maxX = Math.max(0, viewportWidth - 3);
    const maxY = Math.max(0, viewportHeight - 3);
    const leftX = Math.min(2, maxX);
    const topY = Math.min(2, maxY);
    const samplePoints = [
      [leftX, topY],
      [maxX, topY],
      [leftX, maxY],
      [maxX, maxY],
      [Math.floor(viewportWidth / 2), Math.floor(viewportHeight / 2)]
    ];
    let lightSamples = 0;
    let darkSamples = 0;
    const rootElement = getRootElement();

    for (const [x, y] of samplePoints) {
      const hit = document.elementsFromPoint(x, y)
        .find(element => element && element.nodeType === 1);
      let element = hit;
      while (element && element !== body && element !== rootElement) {
        try {
          const style = getComputedStyle(element);
          if (style.backgroundImage && style.backgroundImage !== "none") {
            break;
          }

          const details = getColorDetails(style.backgroundColor);
          if (details && details.alpha >= 0.65) {
            if (details.luminance >= 0.55) {
              lightSamples += 1;
            } else if (details.luminance < 0.18
              && hasVisibleTextOrInteractiveContent(element)
              && hasLightForegroundText(element)) {
              // A dark canvas/tile/map surface is not sufficient evidence that
              // the whole site is natively dark. Require page-like content in
              // the sampled dark region and light foreground text to avoid
              // skipping inversion when the browser/UA supplies a dark
              // transparent shell around an otherwise light page.
              darkSamples += 1;
            }
            break;
          }
        } catch {
          break;
        }
        element = element.parentElement;
      }
    }

    if (lightSamples >= 3) {
      return "light";
    }
    return darkSamples >= 3 ? "dark" : null;
  }

  const getColorDetails = SmartEdgeDarkMode.getColorDetails;
  const getGradientSummary = SmartEdgeDarkMode.getGradientSummary;
  const isDarkColor = SmartEdgeDarkMode.isDarkColor;

  function clearElementProtections(element) {
    if (element.hasAttribute(PRESERVE_ATTRIBUTE)) {
      element.removeAttribute(PRESERVE_ATTRIBUTE);
    }
    if (element.hasAttribute(BORDER_ATTRIBUTE)) {
      element.removeAttribute(BORDER_ATTRIBUTE);
    }
    if (element.hasAttribute(BACKGROUND_ATTRIBUTE)) {
      element.removeAttribute(BACKGROUND_ATTRIBUTE);
    }
    if (element.hasAttribute(TEXT_CONTRAST_ATTRIBUTE)) {
      element.removeAttribute(TEXT_CONTRAST_ATTRIBUTE);
    }
  }

  function clearVisualProtections(scope = document.documentElement) {
    if (!scope) {
      return;
    }

    if (scope.nodeType === 1 && scope.matches(PROTECTION_SELECTOR)) {
      clearElementProtections(scope);
    }
    scope.querySelectorAll(PROTECTION_SELECTOR).forEach(clearElementProtections);
  }

  function finishVisualScan() {
    const shouldRecheckShells = visualScanNeedsShellRecheck || !visualProtectionsInitialized;
    visualScanCurrent = null;
    visualScanScheduled = false;
    visualScanHandle = null;
    visualScanHandleType = null;
    visualScanNeedsShellRecheck = false;
    // Re-evaluate semantic shells after full DOM scans. Some themes load
    // footer/header CSS late, so their computed background can be transparent
    // during the first pass and become dark afterwards.
    if (shouldApplyDarkMode && shouldRecheckShells) {
      document.querySelectorAll(SEMANTIC_SHELL_SELECTOR)
        .forEach(processVisualProtectionElement);
    }
    visualProtectionsInitialized = shouldApplyDarkMode;
    if (shouldApplyDarkMode) {
      getRootElement().setAttribute(ACTIVE_ATTRIBUTE, "on");
    }
    if (resolveVisualScan) {
      resolveVisualScan();
      resolveVisualScan = null;
    }
    if (settings) {
      reportStatus(currentStatus());
    }
  }

  function cancelVisualScan() {
    visualScanQueue = [];
    visualScanCurrent = null;
    visualScanNeedsShellRecheck = false;
    if (visualScanScheduled && visualScanHandle !== null) {
      if (visualScanHandleType === "idle" && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(visualScanHandle);
      } else if (visualScanHandleType === "timeout") {
        clearTimeout(visualScanHandle);
      }
    }
    visualScanScheduled = false;
    visualScanHandle = null;
    visualScanHandleType = null;
    visualProtectionsInitialized = false;
    if (resolveVisualScan) {
      resolveVisualScan();
      resolveVisualScan = null;
    }
  }

  function clearDescendantProtections(element) {
    element.querySelectorAll(PROTECTION_SELECTOR).forEach(clearElementProtections);
  }

  function setProtectedRegion(element, attribute) {
    element.setAttribute(attribute, "on");
    clearDescendantProtections(element);
  }

  function getBackgroundProtectionTarget(element, style) {
    if (style.position !== "absolute" && style.position !== "fixed") {
      return element;
    }

    const elementRect = element.getBoundingClientRect();
    let ancestor = element.parentElement;
    while (ancestor && ancestor !== document.documentElement) {
      const ancestorStyle = getComputedStyle(ancestor);
      if (ancestorStyle.position !== "static") {
        const ancestorRect = ancestor.getBoundingClientRect();
        const widthTolerance = Math.max(8, elementRect.width * 0.05);
        const heightTolerance = Math.max(8, elementRect.height * 0.05);
        if (Math.abs(ancestorRect.width - elementRect.width) <= widthTolerance
          && Math.abs(ancestorRect.height - elementRect.height) <= heightTolerance) {
          return ancestor;
        }
      }
      ancestor = ancestor.parentElement;
    }
    return element;
  }

  function isElementSelfVisible(target, styleCache) {
    if (styleCache.has(target)) {
      return styleCache.get(target);
    }
    const rect = target.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) {
      styleCache.set(target, false);
      return false;
    }
    const style = getComputedStyle(target);
    const visible = style.display !== "none"
      && style.visibility !== "hidden"
      && style.visibility !== "collapse"
      && Number.parseFloat(style.opacity) !== 0;
    styleCache.set(target, visible);
    return visible;
  }

  function hasVisibleText(element, directOnly = false, textPredicate = null) {
    const textWalker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const visibilityCache = new Map();
    const range = document.createRange();
    let textNode = textWalker.nextNode();
    while (textNode) {
      if (textNode.textContent.trim()
        && textNode.parentElement
        && (!directOnly || textNode.parentElement === element)) {
        let visible = true;
        let ancestor = textNode.parentElement;
        while (ancestor) {
          if (!isElementSelfVisible(ancestor, visibilityCache)) {
            visible = false;
            break;
          }
          if (ancestor === element) {
            break;
          }
          ancestor = ancestor.parentElement;
        }

        if (visible) {
          range.selectNodeContents(textNode);
          const rects = range.getClientRects();
          let hasRect = false;
          for (let index = 0; index < rects.length; index += 1) {
            if (rects[index].width > 1 && rects[index].height > 1) {
              hasRect = true;
              break;
            }
          }
          if (hasRect && (!textPredicate || textPredicate(textNode.parentElement))) {
            return true;
          }
        }
      }
      textNode = textWalker.nextNode();
    }

    return false;
  }

  function hasVisibleTextOrInteractiveContent(element) {
    return element.matches(INTERACTIVE_CONTENT_SELECTOR)
      || Boolean(element.querySelector(INTERACTIVE_CONTENT_SELECTOR))
      || hasVisibleText(element);
  }

  function isDarkOverlayStyle(style) {
    if (!style || !style.content || style.content === "none" || style.content === "normal") {
      return false;
    }
    if (style.backgroundImage && style.backgroundImage !== "none") {
      const gradient = getGradientSummary(style.backgroundImage);
      if (gradient && gradient.isDarkOverlay) {
        return true;
      }
    }
    const background = getColorDetails(style.backgroundColor);
    return Boolean(background && background.alpha >= 0.25 && background.luminance < 0.18);
  }

  function hasDarkPseudoOverlay(element) {
    for (const pseudo of ["::before", "::after"]) {
      try {
        if (isDarkOverlayStyle(getComputedStyle(element, pseudo))) {
          return true;
        }
      } catch {
        // Ignore elements that do not expose pseudo-element styles.
      }
    }
    return false;
  }

  function hasCoveringImage(element) {
    const img = element.querySelector("img");
    if (!img) {
      return false;
    }
    const elementRect = element.getBoundingClientRect();
    const imgRect = img.getBoundingClientRect();
    return elementRect.width > 0
      && elementRect.height > 0
      && imgRect.width >= elementRect.width * 0.6
      && imgRect.height >= elementRect.height * 0.6;
  }

  function hasLightForegroundText(element, foreground = null) {
    if (foreground && foreground.alpha >= 0.65 && foreground.luminance >= 0.72) {
      return true;
    }
    return hasVisibleText(element, false, textElement => {
      if (textElement.getAttribute(TEXT_CONTRAST_ATTRIBUTE) === "on") {
        return true;
      }
      const textColor = getColorDetails(getComputedStyle(textElement).color);
      return Boolean(textColor && textColor.alpha >= 0.65 && textColor.luminance >= 0.72);
    });
  }

  function hasLightAncestorBackground(element) {
    let ancestor = element.parentElement;
    while (ancestor) {
      const ancestorStyle = getComputedStyle(ancestor);
      if (ancestorStyle.backgroundImage && ancestorStyle.backgroundImage !== "none") {
        if (URL_FUNC_PATTERN.test(ancestorStyle.backgroundImage)) {
          return false;
        }
        const gradient = getGradientSummary(ancestorStyle.backgroundImage);
        if (gradient) {
          if (gradient.isDark || gradient.isSaturated || gradient.isDarkOverlay) {
            return false;
          }
          if (gradient.isLight) {
            return true;
          }
        }
      }
      const background = getColorDetails(ancestorStyle.backgroundColor);
      if (background && background.alpha >= 0.65) {
        return background.luminance >= 0.55;
      }
      ancestor = ancestor.parentElement;
    }
    return false;
  }

  function evaluateColoredSurface(element, getForeground, isDarkBackground) {
    // Site shells often contain a logo/image and inherit a misleading dark
    // text color even though their computed background is genuinely dark.
    // Preserve semantic dark shells so the page-wide invert does not turn a
    // dark header/navigation/footer into a bright band.
    if (isDarkBackground && element.matches(SEMANTIC_SHELL_SELECTOR)) {
      setProtectedRegion(element, PRESERVE_ATTRIBUTE);
      return true;
    }
    if (isDarkBackground
      && !isLargeInteractiveRegion(element)
      && hasLightForegroundText(element, getForeground())) {
      setProtectedRegion(element, PRESERVE_ATTRIBUTE);
      return true;
    }
    if (hasVisibleTextOrInteractiveContent(element)) {
      return false;
    }
    setProtectedRegion(element, PRESERVE_ATTRIBUTE);
    return true;
  }

  function isLargeInteractiveRegion(element) {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    if (!viewportWidth || !viewportHeight) {
      return false;
    }

    const rect = element.getBoundingClientRect();
    return rect.width >= viewportWidth * 0.6
      && rect.height >= viewportHeight * 0.6
      && element.querySelectorAll(APP_SHELL_CONTROL_SELECTOR).length
        >= LARGE_INTERACTIVE_REGION_MIN_CONTROLS;
  }

  function processVisualProtectionElement(element) {
    clearElementProtections(element);
    if (SKIP_SUBTREE_TAGS.has(element.tagName.toUpperCase())) {
      return true;
    }
    if (element.parentElement && element.parentElement.closest(ACTIVE_PROTECTION_SELECTOR)) {
      return true;
    }

    let style;
    try {
      style = getComputedStyle(element);
    } catch {
      return true;
    }
    if (style.display === "none") {
      return true;
    }

    let foregroundLoaded = false;
    let foregroundValue = null;
    const getForeground = () => {
      if (!foregroundLoaded) {
        foregroundLoaded = true;
        foregroundValue = getColorDetails(style.color);
      }
      return foregroundValue;
    };

    if (style.backgroundImage && style.backgroundImage !== "none") {
      const target = getBackgroundProtectionTarget(element, style);
      const containsImage = URL_FUNC_PATTERN.test(style.backgroundImage);
      if (!containsImage) {
        const gradient = getGradientSummary(style.backgroundImage);
        if (gradient && (gradient.isDark || gradient.isSaturated)) {
          return evaluateColoredSurface(element, getForeground, gradient.isDark);
        }
        if (hasVisibleTextOrInteractiveContent(target)) {
          return false;
        }
        setProtectedRegion(target, BACKGROUND_ATTRIBUTE);
        return target === element;
      }

      const hasMixedContent = hasVisibleTextOrInteractiveContent(target);
      if (!hasMixedContent) {
        setProtectedRegion(target, BACKGROUND_ATTRIBUTE);
        return target === element;
      }

      const targetRect = target.getBoundingClientRect();
      const isCompactImage = targetRect.width <= MIXED_BACKGROUND_IMAGE_MAX_SIZE
        && targetRect.height <= MIXED_BACKGROUND_IMAGE_MAX_SIZE;
      if (isCompactImage) {
        setProtectedRegion(target, BACKGROUND_ATTRIBUTE);
        return target === element;
      }

      if (!isLargeInteractiveRegion(target)) {
        const inlineGradient = getGradientSummary(style.backgroundImage);
        const hasDarkScrim = Boolean(inlineGradient && inlineGradient.isDarkOverlay)
          || hasDarkPseudoOverlay(element)
          || (target !== element && hasDarkPseudoOverlay(target));
        const isMediaCardWithLightText = !hasDarkScrim
          && window.innerWidth > 0
          && window.innerHeight > 0
          && targetRect.width < window.innerWidth * 0.85
          && targetRect.height < window.innerHeight * 0.85
          && hasLightForegroundText(target);
        if (hasDarkScrim || isMediaCardWithLightText) {
          setProtectedRegion(target, BACKGROUND_ATTRIBUTE);
          return target === element;
        }
      }
      return false;
    }
    if (element === document.body) {
      return false;
    }

    const background = getColorDetails(style.backgroundColor);
    if (background
      && background.alpha >= 0.65
      && (background.saturation >= 0.42 || background.luminance < 0.18)) {
      return evaluateColoredSurface(element, getForeground, background.luminance < 0.18);
    }

    if (background
      && background.alpha >= 0.4
      && background.luminance < 0.18
      && !isLargeInteractiveRegion(element)
      && hasLightForegroundText(element, getForeground())) {
      setProtectedRegion(element, PRESERVE_ATTRIBUTE);
      return true;
    }

    if (hasCoveringImage(element) && hasDarkPseudoOverlay(element)) {
      setProtectedRegion(element, PRESERVE_ATTRIBUTE);
      return true;
    }

    if (!background || background.alpha < 0.65) {
      const foreground = getForeground();
      if (foreground
        && foreground.alpha >= 0.65
        && foreground.luminance >= 0.72
        && hasVisibleText(element, true)
        && hasLightAncestorBackground(element)) {
        element.setAttribute(TEXT_CONTRAST_ATTRIBUTE, "on");
        return false;
      }
    }

    let lastBorderColorString = "";
    let lastBorderColor = null;
    for (let index = 0; index < BORDER_SIDES.length; index += 1) {
      const side = BORDER_SIDES[index];
      const width = Number.parseFloat(style[`border${side}Width`]);
      if (!(width > 0)) {
        continue;
      }
      const colorString = style[`border${side}Color`];
      if (colorString !== lastBorderColorString) {
        lastBorderColorString = colorString;
        lastBorderColor = getColorDetails(colorString);
      }
      if (lastBorderColor
        && lastBorderColor.alpha >= 0.7
        && lastBorderColor.saturation <= 0.12
        && lastBorderColor.brightness >= 0.72) {
        element.setAttribute(BORDER_ATTRIBUTE, "on");
        break;
      }
    }
    return false;
  }

  function advancePastSubtree(scan, element) {
    if (element === scan.scope || !element.isConnected) {
      return null;
    }
    const walker = scan.walker;
    if (typeof walker.nextSibling === "function" && typeof walker.parentNode === "function") {
      walker.currentNode = element;
      while (true) {
        const sibling = walker.nextSibling();
        if (sibling) {
          return sibling;
        }
        const parent = walker.parentNode();
        if (!parent || parent === scan.scope) {
          return null;
        }
      }
    }
    return walker.nextNode();
  }

  function scheduleVisualScan() {
    if (visualScanScheduled) {
      return;
    }
    visualScanScheduled = true;
    if (typeof window.requestIdleCallback === "function") {
      visualScanHandleType = "idle";
      visualScanHandle = window.requestIdleCallback(processVisualScan, { timeout: 100 });
    } else {
      visualScanHandleType = "timeout";
      visualScanHandle = window.setTimeout(
        () => processVisualScan({ didTimeout: true, timeRemaining: () => 10 }),
        0
      );
    }
  }

  function processVisualScan(deadline) {
    visualScanScheduled = false;
    visualScanHandle = null;
    visualScanHandleType = null;
    if (!shouldApplyDarkMode) {
      cancelVisualScan();
      return;
    }

    let visited = 0;
    const scanStartedAt = performance.now();
    while (visited < VISUAL_SCAN_MAX_ELEMENTS
      && performance.now() - scanStartedAt < VISUAL_SCAN_MAX_DURATION_MS
      && (deadline.didTimeout || deadline.timeRemaining() > 2)) {
      if (!visualScanCurrent) {
        const scope = visualScanQueue.shift();
        if (!scope) {
          finishVisualScan();
          return;
        }
        if (!scope.isConnected) {
          continue;
        }
        const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT);
        visualScanCurrent = {
          scope,
          walker,
          next: scope
        };
      }

      const scan = visualScanCurrent;
      if (!scan.next) {
        visualScanCurrent = null;
        continue;
      }
      const element = scan.next;
      const skipSubtree = processVisualProtectionElement(element);
      scan.next = skipSubtree
        ? advancePastSubtree(scan, element)
        : scan.walker.nextNode();
      visited += 1;
    }

    if (visualScanCurrent || visualScanQueue.length > 0) {
      scheduleVisualScan();
    } else {
      finishVisualScan();
    }
  }

  function queueVisualProtectionScan(scope) {
    if (!scope || scope.nodeType !== 1 || !shouldApplyDarkMode) {
      return;
    }
    if (scope === document.body || scope.matches(SEMANTIC_SHELL_SELECTOR)) {
      visualScanNeedsShellRecheck = true;
    }
    if (!resolveVisualScan) {
      visualScanPromise = new Promise(resolve => {
        resolveVisualScan = resolve;
      });
    }
    if (visualScanQueue.some(queued => queued === scope || queued.contains(scope))) {
      return;
    }
    visualScanQueue = visualScanQueue.filter(queued => !scope.contains(queued));
    visualScanQueue.push(scope);
    scheduleVisualScan();
  }

  function waitForVisualScan() {
    return visualScanPromise;
  }

  function detectNativeDarkMode() {
    const rootElement = getRootElement();
    if (!rootElement || !nativeDarkDetectionDirty) {
      return cachedNativeDark;
    }

    const wasActive = rootElement.getAttribute(ACTIVE_ATTRIBUTE) === "on";
    if (wasActive) {
      rootElement.removeAttribute(ACTIVE_ATTRIBUTE);
    }

    const body = document.body;
    const elements = [rootElement, body].filter(Boolean);
    const markerFound = elements.some(hasDarkMarker);
    const backgroundState = getBackgroundState(elements);
    const colorSchemeFound = elements.some(element => {
      try {
        const colorSchemes = getComputedStyle(element).colorScheme
          .toLowerCase()
          .split(/\s+/);
        return colorSchemes.includes("dark") && !colorSchemes.includes("light");
      } catch {
        return false;
      }
    });

    if (wasActive) {
      rootElement.setAttribute(ACTIVE_ATTRIBUTE, "on");
    }
    cachedNativeDark = backgroundState === "light"
      ? false
      : backgroundState === "dark" || markerFound || colorSchemeFound;
    nativeDarkDetectionDirty = !body;
    return cachedNativeDark;
  }

  function scheduleIsActive(now) {
    const start = settings.scheduleStart.split(":").map(Number);
    const end = settings.scheduleEnd.split(":").map(Number);
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const startMinutes = start[0] * 60 + start[1];
    const endMinutes = end[0] * 60 + end[1];

    if (startMinutes === endMinutes) {
      return true;
    }
    if (startMinutes < endMinutes) {
      return currentMinutes >= startMinutes && currentMinutes < endMinutes;
    }
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }

  function getEnabledPreference() {
    const override = getHostnameOverride();
    if (override && typeof override.enabled === "boolean") {
      return override.enabled;
    }
    if (settings.mode === "manual") {
      return false;
    }
    if (settings.mode === "always") {
      return true;
    }
    return settings.autoStrategy === "schedule"
      ? scheduleIsActive(new Date())
      : mediaQuery.matches;
  }

  function reportStatus(status) {
    const serialized = JSON.stringify(status);
    if (serialized === lastStatus) {
      return;
    }
    lastStatus = serialized;
    chrome.runtime.sendMessage({ type: "SEDM_REPORT_STATUS", status }, () => {
      void chrome.runtime.lastError;
    });
  }

  function getVisualProtectionCounts() {
    if (!shouldApplyDarkMode) {
      return {
        protectedRegions: 0,
        protectedBorders: 0,
        protectedBackgrounds: 0
      };
    }

    let protectedRegions = 0;
    let protectedBorders = 0;
    let protectedBackgrounds = 0;
    const elements = document.querySelectorAll(PROTECTION_SELECTOR);
    for (let index = 0; index < elements.length; index += 1) {
      const element = elements[index];
      if (element.getAttribute(PRESERVE_ATTRIBUTE) === "on") {
        protectedRegions += 1;
      }
      if (element.getAttribute(BORDER_ATTRIBUTE) === "on") {
        protectedBorders += 1;
      }
      if (element.getAttribute(BACKGROUND_ATTRIBUTE) === "on") {
        protectedBackgrounds += 1;
      }
    }
    return {
      protectedRegions,
      protectedBorders,
      protectedBackgrounds
    };
  }

  function cancelQueuedApply() {
    if (applyFrame === null) {
      return;
    }
    if (typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(applyFrame);
    } else {
      clearTimeout(applyFrame);
    }
    applyFrame = null;
  }

  function applySettings() {
    cancelQueuedApply();
    const rootElement = getRootElement();
    if (!rootElement || !settings) {
      return;
    }

    const override = getHostnameOverride() || {};
    const forceDark = override.forceDark === true;
    const enabled = getEnabledPreference() || forceDark;
    const nativeDark = enabled && !forceDark ? detectNativeDarkMode() : cachedNativeDark;
    const shouldApply = enabled && (forceDark || !nativeDark);
    shouldApplyDarkMode = shouldApply;

    if (shouldApply) {
      rootElement.setAttribute(ACTIVE_ATTRIBUTE, "on");
      if (!visualProtectionsInitialized && document.body && !resolveVisualScan) {
        queueVisualProtectionScan(document.body);
      }
    } else {
      rootElement.removeAttribute(ACTIVE_ATTRIBUTE);
      cancelVisualScan();
      clearVisualProtections();
    }

    reportStatus({
      enabled,
      applied: rootElement.getAttribute(ACTIVE_ATTRIBUTE) === "on",
      nativeDark,
      skipped: enabled && nativeDark && !forceDark,
      forced: forceDark,
      hostname: location.hostname,
      ...getVisualProtectionCounts()
    });
    resetScheduleTimer();
  }

  function queueApply() {
    if (applyFrame !== null) {
      return;
    }
    if (typeof window.requestAnimationFrame === "function") {
      applyFrame = window.requestAnimationFrame(() => {
        applyFrame = null;
        applySettings();
      });
    } else {
      applyFrame = window.setTimeout(() => {
        applyFrame = null;
        applySettings();
      }, 0);
    }
  }

  function observeThemeAttributes(element) {
    if (!element || !observer) {
      return;
    }
    observer.observe(element, {
      attributes: true,
      attributeFilter: THEME_ATTRIBUTES
    });
  }

  function startObserver() {
    const rootElement = getRootElement();
    if (!rootElement || observer) {
      return;
    }

    observer = new MutationObserver(records => {
      let shouldApply = false;
      for (const record of records) {
        if (record.type === "childList") {
          const target = record.target;
          const targetProtectedAncestor = target
            && target.nodeType === 1
            && target.closest(ACTIVE_PROTECTION_SELECTOR);
          let hasElementAdded = false;

          for (let index = 0; index < record.addedNodes.length; index += 1) {
            const node = record.addedNodes[index];
            if (node.nodeType !== 1) {
              continue;
            }
            hasElementAdded = true;
            if (targetProtectedAncestor) {
              queueVisualProtectionScan(targetProtectedAncestor);
              break;
            }
            const protectedAncestor = node.parentElement && node.parentElement !== target
              ? node.parentElement.closest(ACTIVE_PROTECTION_SELECTOR)
              : null;
            queueVisualProtectionScan(protectedAncestor || node);
          }

          if (hasElementAdded
            && (target === document.body || target === rootElement)
            && (lastBackgroundNeedsWrapperCheck || !document.body)) {
            nativeDarkDetectionDirty = true;
            shouldApply = true;
          }
          continue;
        }

        if (record.target === rootElement || record.target === document.body) {
          nativeDarkDetectionDirty = true;
          queueVisualProtectionScan(document.body);
          shouldApply = true;
        } else if (!record.target.parentElement
          || !record.target.parentElement.closest(ACTIVE_PROTECTION_SELECTOR)) {
          queueVisualProtectionScan(record.target);
        }
      }
      if (shouldApply) {
        queueApply();
      }
    });
    observeThemeAttributes(rootElement);
    if (document.body) {
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: THEME_ATTRIBUTES,
        childList: true,
        subtree: true
      });
    } else {
      bodyObserver = new MutationObserver(() => {
        if (document.body) {
          observer.observe(document.body, {
            attributes: true,
            attributeFilter: THEME_ATTRIBUTES,
            childList: true,
            subtree: true
          });
          bodyObserver.disconnect();
          bodyObserver = null;
          nativeDarkDetectionDirty = true;
          queueVisualProtectionScan(document.body);
          queueApply();
        }
      });
      bodyObserver.observe(rootElement, { childList: true });
    }
  }

  function resetScheduleTimer() {
    const needsTimer = Boolean(
      settings && settings.mode === "auto" && settings.autoStrategy === "schedule"
    );
    if (needsTimer && scheduleTimer === null) {
      scheduleTimer = setInterval(applySettings, 60 * 1000);
    } else if (!needsTimer && scheduleTimer !== null) {
      clearInterval(scheduleTimer);
      scheduleTimer = null;
    }
  }

  function receiveSettings(value) {
    settings = cleanSettings(value);
    // Settings can arrive again after the document has finished loading (for
    // example from the live-site runner). Re-evaluate native dark mode instead
    // of reusing a result captured while the page shell was incomplete.
    nativeDarkDetectionDirty = true;
    startObserver();
    applySettings();
  }

  function requestSettingsFromBackground() {
    chrome.runtime.sendMessage({ type: "SEDM_GET_SETTINGS" }, response => {
      if (chrome.runtime.lastError) {
        console.error("Smart Edge Dark Mode could not load settings:", chrome.runtime.lastError.message);
        return;
      }
      if (response && response.ok) {
        receiveSettings(response.settings);
      } else if (response && response.error) {
        console.error("Smart Edge Dark Mode could not load settings:", response.error);
      }
    });
  }

  function loadSettings() {
    chrome.storage.local.get(SETTINGS_CACHE_KEY, stored => {
      if (chrome.runtime.lastError) {
        console.error(
          "Smart Edge Dark Mode could not read cached settings; requesting settings from the service worker:",
          chrome.runtime.lastError.message
        );
        requestSettingsFromBackground();
        return;
      }

      const cachedSettings = stored && stored[SETTINGS_CACHE_KEY];
      if (cachedSettings) {
        receiveSettings(cachedSettings);
      } else {
        requestSettingsFromBackground();
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== "string") {
      return false;
    }
    if (message.type === "SEDM_SETTINGS_UPDATED" || message.type === "SEDM_UPDATE_SETTINGS") {
      receiveSettings(message.settings);
      if (message.type === "SEDM_UPDATE_SETTINGS") {
        waitForVisualScan().then(() => {
          sendResponse({ ok: true, status: currentStatus() });
        });
        return true;
      }
      return false;
    }
    if (message.type === "SEDM_GET_STATUS") {
      applySettings();
      sendResponse({ ok: true, status: currentStatus() });
      return false;
    }
    return false;
  });

  function currentStatus() {
    if (!settings) {
      return null;
    }
    const override = getHostnameOverride() || {};
    const forceDark = override.forceDark === true;
    const enabled = getEnabledPreference() || forceDark;
    const nativeDark = enabled && !forceDark ? detectNativeDarkMode() : cachedNativeDark;
    const rootElement = getRootElement();
    const applied = Boolean(rootElement && rootElement.getAttribute(ACTIVE_ATTRIBUTE) === "on");
    return {
      enabled,
      applied,
      nativeDark,
      skipped: enabled && nativeDark && !forceDark,
      forced: forceDark,
      hostname: location.hostname,
      ...getVisualProtectionCounts()
    };
  }

  function onColorSchemeChange() {
    if (settings && settings.mode === "auto" && settings.autoStrategy === "system") {
      nativeDarkDetectionDirty = true;
      applySettings();
    }
  }

  if (typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", onColorSchemeChange);
  } else if (typeof mediaQuery.addListener === "function") {
    mediaQuery.addListener(onColorSchemeChange);
  }

  document.addEventListener("DOMContentLoaded", () => {
    startObserver();
    applySettings();
  }, { once: true });
  window.addEventListener("load", () => {
    if (settings) {
      nativeDarkDetectionDirty = true;
      applySettings();
    }
    if (shouldApplyDarkMode && document.body) {
      queueVisualProtectionScan(document.body);
    }
  }, { once: true });
  window.addEventListener("pageshow", event => {
    nativeDarkDetectionDirty = true;
    applySettings();
    if (event.persisted && shouldApplyDarkMode && document.body) {
      queueVisualProtectionScan(document.body);
    }
  });

  loadSettings();
})();
