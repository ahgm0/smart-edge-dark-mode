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
  let visualScanPromise = Promise.resolve();
  let resolveVisualScan = null;
  let visualProtectionsInitialized = false;
  let shouldApplyDarkMode = false;
  let nativeDarkDetectionDirty = true;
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

  function hasDarkMarker(element) {
    if (!element) {
      return false;
    }

    for (const name of ["data-theme", "data-color-mode", "data-bs-theme"]) {
      const value = element.getAttribute(name);
      if (value && /\b(dark|night|black)\b/i.test(value)) {
        return true;
      }
    }

    if (element.hasAttribute("data-darkreader-mode")) {
      return true;
    }

    const classValue = typeof element.className === "string"
      ? element.className
      : element.getAttribute("class") || "";
    const darkThemeClassPattern = /^(?:(?:theme|is|has|mode|color[-_]scheme)[-_]+)?(?:dark|night)(?:[-_]*(?:mode|theme|active|enabled|on|selected))*$/i;
    return classValue.split(/\s+/).some(className => darkThemeClassPattern.test(className));
  }

  function compositeBackground(foreground, background) {
    const alpha = foreground.alpha + background.alpha * (1 - foreground.alpha);
    if (alpha <= 0) {
      return null;
    }

    const rgb = foreground.rgb.map((channel, index) => (
      channel * foreground.alpha
      + background.rgb[index] * background.alpha * (1 - foreground.alpha)
    ) / alpha);
    return getColorDetails(`rgba(${rgb.join(", ")}, ${alpha})`);
  }

  function getBackgroundState(elements) {
    let background = null;
    let needsWrapperCheck = false;

    for (const element of elements) {
      try {
        const style = getComputedStyle(element);
        if (style.backgroundImage && style.backgroundImage !== "none") {
          return null;
        }

        const layer = getColorDetails(style.backgroundColor);
        if (!layer) {
          needsWrapperCheck = true;
          continue;
        }
        background = background
          ? compositeBackground(layer, background)
          : layer;
      } catch {
        needsWrapperCheck = true;
      }
    }

    if (background && background.alpha >= 0.65) {
      if (background.luminance >= 0.55) {
        return "light";
      }
      if (background.luminance < 0.18) {
        return "dark";
      }
    } else {
      needsWrapperCheck = true;
    }

    if (!needsWrapperCheck || typeof document.elementsFromPoint !== "function") {
      return null;
    }

    const body = document.body;
    if (!body) {
      return null;
    }

    const samplePoints = [
      [2, 2],
      [window.innerWidth - 3, 2],
      [2, window.innerHeight - 3],
      [window.innerWidth - 3, window.innerHeight - 3],
      [Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 2)]
    ];
    let lightSamples = 0;
    let darkSamples = 0;

    for (const [x, y] of samplePoints) {
      const hit = document.elementsFromPoint(x, y)
        .find(element => element && element.nodeType === 1);
      let element = hit;
      while (element && element !== body && element !== getRootElement()) {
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
              && hasVisibleTextOrInteractiveContent(element)) {
              // A dark canvas/tile/map surface is not sufficient evidence that
              // the whole site is natively dark. Require page-like content in
              // the sampled dark region to avoid skipping inversion on visual
              // applications whose transparent document shell overlays dark
              // imagery or a dark drawing surface.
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

  function clearVisualProtections(scope = document.documentElement) {
    if (!scope) {
      return;
    }

    const selector = `[${PRESERVE_ATTRIBUTE}], [${BORDER_ATTRIBUTE}], [${BACKGROUND_ATTRIBUTE}], [${TEXT_CONTRAST_ATTRIBUTE}]`;
    if (scope.nodeType === 1 && scope.matches(selector)) {
      scope.removeAttribute(PRESERVE_ATTRIBUTE);
      scope.removeAttribute(BORDER_ATTRIBUTE);
      scope.removeAttribute(BACKGROUND_ATTRIBUTE);
      scope.removeAttribute(TEXT_CONTRAST_ATTRIBUTE);
    }
    scope.querySelectorAll(selector).forEach(element => {
      element.removeAttribute(PRESERVE_ATTRIBUTE);
      element.removeAttribute(BORDER_ATTRIBUTE);
      element.removeAttribute(BACKGROUND_ATTRIBUTE);
      element.removeAttribute(TEXT_CONTRAST_ATTRIBUTE);
    });
  }

  function finishVisualScan() {
    visualScanCurrent = null;
    visualScanScheduled = false;
    visualScanHandle = null;
    visualScanHandleType = null;
    // Re-evaluate semantic shells after the full DOM scan. Some themes load
    // footer/header CSS late, so their computed background can be transparent
    // during the first pass and become dark afterwards.
    if (shouldApplyDarkMode) {
      document.querySelectorAll("header, nav, footer, [role=\"banner\"]")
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
    element.querySelectorAll(
      `[${PRESERVE_ATTRIBUTE}], [${BORDER_ATTRIBUTE}], [${BACKGROUND_ATTRIBUTE}], [${TEXT_CONTRAST_ATTRIBUTE}]`
    ).forEach(descendant => {
      descendant.removeAttribute(PRESERVE_ATTRIBUTE);
      descendant.removeAttribute(BORDER_ATTRIBUTE);
      descendant.removeAttribute(BACKGROUND_ATTRIBUTE);
      descendant.removeAttribute(TEXT_CONTRAST_ATTRIBUTE);
    });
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

  function hasVisibleText(element, directOnly = false, textPredicate = null) {
    const textWalker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let textNode = textWalker.nextNode();
    while (textNode) {
      if (textNode.textContent.trim()
        && textNode.parentElement
        && (!directOnly || textNode.parentElement === element)) {
        let visible = true;
        let ancestor = textNode.parentElement;
        while (ancestor) {
          const rect = ancestor.getBoundingClientRect();
          const style = getComputedStyle(ancestor);
          if (rect.width <= 1
            || rect.height <= 1
            || style.display === "none"
            || style.visibility === "hidden"
            || style.visibility === "collapse"
            || Number.parseFloat(style.opacity) === 0) {
            visible = false;
            break;
          }
          if (ancestor === element) {
            break;
          }
          ancestor = ancestor.parentElement;
        }

        if (visible) {
          const range = document.createRange();
          range.selectNodeContents(textNode);
          if (Array.from(range.getClientRects()).some(rect => rect.width > 1 && rect.height > 1)
            && (!textPredicate || textPredicate(textNode.parentElement))) {
            return true;
          }
        }
      }
      textNode = textWalker.nextNode();
    }

    return false;
  }

  function hasVisibleTextOrInteractiveContent(element) {
    return hasVisibleText(element)
      || element.matches(INTERACTIVE_CONTENT_SELECTOR)
      || Boolean(element.querySelector(INTERACTIVE_CONTENT_SELECTOR));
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
        if (/\burl\(/i.test(ancestorStyle.backgroundImage)) {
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

  function evaluateColoredSurface(element, foreground, isDarkBackground) {
    const hasLightForeground = hasLightForegroundText(element, foreground);
    const shouldPreserveDarkPanel = isDarkBackground
      && hasLightForeground
      && !isLargeInteractiveRegion(element);
    // Site shells often contain a logo/image and inherit a misleading dark
    // text color even though their computed background is genuinely dark.
    // Preserve semantic dark shells so the page-wide invert does not turn a
    // dark header/navigation/footer into a bright band.
    const isDarkSemanticShell = isDarkBackground
      && element.matches("header, nav, footer, [role=\"banner\"]");
    if (isDarkSemanticShell) {
      element.setAttribute(PRESERVE_ATTRIBUTE, "on");
      clearDescendantProtections(element);
      return true;
    }
    if (hasVisibleTextOrInteractiveContent(element)
      && !shouldPreserveDarkPanel) {
      return false;
    }
    element.setAttribute(PRESERVE_ATTRIBUTE, "on");
    clearDescendantProtections(element);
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
    element.removeAttribute(PRESERVE_ATTRIBUTE);
    element.removeAttribute(BORDER_ATTRIBUTE);
    element.removeAttribute(BACKGROUND_ATTRIBUTE);
    element.removeAttribute(TEXT_CONTRAST_ATTRIBUTE);
    if (element.matches("img, video, picture, canvas, svg, iframe, script, style")) {
      return;
    }
    if (element.parentElement
      && element.parentElement.closest(
        `[${PRESERVE_ATTRIBUTE}="on"], [${BACKGROUND_ATTRIBUTE}="on"]`
      )) {
      return;
    }

    let style;
    try {
      style = getComputedStyle(element);
    } catch {
      return;
    }

    const foreground = getColorDetails(style.color);
    if (style.backgroundImage && style.backgroundImage !== "none") {
      const target = getBackgroundProtectionTarget(element, style);
      const containsImage = /\burl\(/i.test(style.backgroundImage);
      if (!containsImage) {
        const gradient = getGradientSummary(style.backgroundImage);
        if (gradient && (gradient.isDark || gradient.isSaturated)) {
          evaluateColoredSurface(element, foreground, gradient.isDark);
          return;
        }
        if (hasVisibleTextOrInteractiveContent(target)) {
          return;
        }
        target.setAttribute(BACKGROUND_ATTRIBUTE, "on");
        clearDescendantProtections(target);
        return;
      }

      const hasMixedContent = hasVisibleTextOrInteractiveContent(target);
      const targetRect = target.getBoundingClientRect();
      const isCompactImage = targetRect.width <= MIXED_BACKGROUND_IMAGE_MAX_SIZE
        && targetRect.height <= MIXED_BACKGROUND_IMAGE_MAX_SIZE;
      const inlineGradient = getGradientSummary(style.backgroundImage);
      const hasDarkInlineScrim = Boolean(inlineGradient && inlineGradient.isDarkOverlay);
      const hasDarkScrim = hasMixedContent
        && !isLargeInteractiveRegion(target)
        && (hasDarkInlineScrim
          || hasDarkPseudoOverlay(element)
          || (target !== element && hasDarkPseudoOverlay(target)));
      const isMediaCardWithLightText = hasMixedContent
        && !isLargeInteractiveRegion(target)
        && window.innerWidth > 0
        && window.innerHeight > 0
        && targetRect.width < window.innerWidth * 0.85
        && targetRect.height < window.innerHeight * 0.85
        && hasLightForegroundText(target);
      if (hasMixedContent
        && !isCompactImage
        && !hasDarkScrim
        && !isMediaCardWithLightText) {
        return;
      }
      target.setAttribute(BACKGROUND_ATTRIBUTE, "on");
      clearDescendantProtections(target);
      return;
    }
    if (element === document.body) {
      return;
    }

    const background = getColorDetails(style.backgroundColor);
    if (background
      && background.alpha >= 0.65
      && (background.saturation >= 0.42 || background.luminance < 0.18)) {
      evaluateColoredSurface(element, foreground, background.luminance < 0.18);
      return;
    }

    if (background
      && background.alpha >= 0.4
      && background.luminance < 0.18
      && !isLargeInteractiveRegion(element)
      && hasLightForegroundText(element, foreground)) {
      element.setAttribute(PRESERVE_ATTRIBUTE, "on");
      clearDescendantProtections(element);
      return;
    }

    if (hasCoveringImage(element) && hasDarkPseudoOverlay(element)) {
      element.setAttribute(PRESERVE_ATTRIBUTE, "on");
      clearDescendantProtections(element);
      return;
    }

    if (foreground
      && foreground.alpha >= 0.65
      && foreground.luminance >= 0.72
      && hasVisibleText(element, true)
      && hasLightAncestorBackground(element)) {
      element.setAttribute(TEXT_CONTRAST_ATTRIBUTE, "on");
      return;
    }

    const hasVisibleBorder = ["Top", "Right", "Bottom", "Left"].some(side => {
      const width = Number.parseFloat(style[`border${side}Width`]);
      const color = getColorDetails(style[`border${side}Color`]);
      return width > 0
        && color
        && color.alpha >= 0.7
        && color.saturation <= 0.12
        && color.brightness >= 0.72;
    });
    if (hasVisibleBorder) {
      element.setAttribute(BORDER_ATTRIBUTE, "on");
    }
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
      scan.next = scan.walker.nextNode();
      processVisualProtectionElement(element);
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
    const override = settings.overrides[location.hostname];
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
    return {
      protectedRegions: document.querySelectorAll(`[${PRESERVE_ATTRIBUTE}="on"]`).length,
      protectedBorders: document.querySelectorAll(`[${BORDER_ATTRIBUTE}="on"]`).length,
      protectedBackgrounds: document.querySelectorAll(`[${BACKGROUND_ATTRIBUTE}="on"]`).length
    };
  }

  function applySettings() {
    const rootElement = getRootElement();
    if (!rootElement || !settings) {
      return;
    }

    const override = settings.overrides[location.hostname] || {};
    const enabled = getEnabledPreference() || override.forceDark === true;
    const forceDark = override.forceDark === true;
    const nativeDark = detectNativeDarkMode();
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
          record.addedNodes.forEach(node => {
            if (node.nodeType === 1) {
              const protectedAncestor = node.parentElement
                && node.parentElement.closest(
                  `[${PRESERVE_ATTRIBUTE}="on"], [${BACKGROUND_ATTRIBUTE}="on"]`
                );
              queueVisualProtectionScan(protectedAncestor || node);
            }
          });
          if (record.target === document.body || record.target === rootElement) {
            nativeDarkDetectionDirty = true;
            shouldApply = true;
          }
          continue;
        }

        if (record.attributeName === "class" || record.attributeName === "style") {
          if (record.target === rootElement || record.target === document.body) {
            nativeDarkDetectionDirty = true;
            queueVisualProtectionScan(document.body);
            shouldApply = true;
          } else {
            queueVisualProtectionScan(record.target);
          }
        } else if (record.target === rootElement || record.target === document.body) {
          nativeDarkDetectionDirty = true;
          queueVisualProtectionScan(document.body);
          shouldApply = true;
        } else {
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
    if (scheduleTimer !== null) {
      clearInterval(scheduleTimer);
      scheduleTimer = null;
    }
    if (settings && settings.mode === "auto" && settings.autoStrategy === "schedule") {
      scheduleTimer = setInterval(applySettings, 60 * 1000);
    }
  }

  function receiveSettings(value) {
    settings = cleanSettings(value);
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
    const override = settings.overrides[location.hostname] || {};
    const enabled = getEnabledPreference() || override.forceDark === true;
    const nativeDark = detectNativeDarkMode();
    const rootElement = getRootElement();
    const applied = Boolean(rootElement && rootElement.getAttribute(ACTIVE_ATTRIBUTE) === "on");
    return {
      enabled,
      applied,
      nativeDark,
      skipped: enabled && nativeDark && override.forceDark !== true,
      forced: override.forceDark === true,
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
