(() => {
  const SETTINGS_KEY = "smartEdgeDarkModeSettings";
  const ACTIVE_ATTRIBUTE = "data-smart-edge-dark-mode";
  const PRESERVE_ATTRIBUTE = "data-sedm-preserve";
  const BORDER_ATTRIBUTE = "data-sedm-border";
  let root = document.documentElement;
  let settings = null;
  let observer = null;
  let bodyObserver = null;
  let scheduleTimer = null;
  let detectionTimer = null;
  let visualProtectionsDirty = true;
  let lastStatus = null;
  let detectionQueued = false;
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function getRootElement() {
    root = root || document.documentElement;
    return root;
  }

  function isValidTime(value) {
    return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  function cleanSettings(value) {
    const source = value && typeof value === "object" ? value : {};
    return {
      mode: source.mode === "manual" ? "manual" : "auto",
      autoStrategy: source.autoStrategy === "schedule" ? "schedule" : "system",
      scheduleStart: isValidTime(source.scheduleStart) ? source.scheduleStart : "18:00",
      scheduleEnd: isValidTime(source.scheduleEnd) ? source.scheduleEnd : "06:00",
      overrides: source.overrides && typeof source.overrides === "object" ? source.overrides : {}
    };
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

  function parseColor(color) {
    const match = color && color.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
    if (!match) {
      return null;
    }

    const alphaText = match[4];
    const alpha = alphaText
      ? (alphaText.endsWith("%") ? Number(alphaText.slice(0, -1)) / 100 : Number(alphaText))
      : 1;
    if (!Number.isFinite(alpha) || alpha <= 0) {
      return null;
    }

    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }

  function getColorDetails(color) {
    const match = color && color.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
    if (!match) {
      return null;
    }

    const alphaText = match[4];
    const alpha = alphaText
      ? (alphaText.endsWith("%") ? Number(alphaText.slice(0, -1)) / 100 : Number(alphaText))
      : 1;
    const rgb = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (!Number.isFinite(alpha) || alpha <= 0 || rgb.some(channel => !Number.isFinite(channel))) {
      return null;
    }

    const maximum = Math.max(...rgb);
    const minimum = Math.min(...rgb);
    const luminance = rgb
      .map(channel => {
        const normalized = channel / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : Math.pow((normalized + 0.055) / 1.055, 2.4);
      })
      .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
    return {
      alpha,
      saturation: maximum === 0 ? 0 : (maximum - minimum) / maximum,
      brightness: maximum / 255,
      luminance
    };
  }

  function isDarkColor(color) {
    const rgb = parseColor(color);
    if (!rgb) {
      return false;
    }

    const luminance = rgb
      .map(channel => {
        const normalized = channel / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : Math.pow((normalized + 0.055) / 1.055, 2.4);
      })
      .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
    return luminance < 0.18;
  }

  function clearVisualProtections() {
    document.querySelectorAll(`[${PRESERVE_ATTRIBUTE}], [${BORDER_ATTRIBUTE}]`).forEach(element => {
      element.removeAttribute(PRESERVE_ATTRIBUTE);
      element.removeAttribute(BORDER_ATTRIBUTE);
    });
  }

  function refreshVisualProtections() {
    const rootElement = getRootElement();
    const body = document.body;
    if (!rootElement || !body) {
      return;
    }

    const wasActive = rootElement.getAttribute(ACTIVE_ATTRIBUTE) === "on";
    if (wasActive) {
      rootElement.removeAttribute(ACTIVE_ATTRIBUTE);
    }
    clearVisualProtections();

    const walker = document.createTreeWalker(body, NodeFilter.SHOW_ELEMENT);
    let visited = 0;
    let element = walker.nextNode();
    while (element && visited < 1800) {
      visited += 1;
      if (element.parentElement && element.parentElement.closest(`[${PRESERVE_ATTRIBUTE}="on"]`)) {
        element = walker.nextNode();
        continue;
      }
      if (element.matches("img, video, picture, canvas, svg, iframe, script, style")) {
        element = walker.nextNode();
        continue;
      }

      let style;
      try {
        style = getComputedStyle(element);
      } catch {
        element = walker.nextNode();
        continue;
      }

      const background = getColorDetails(style.backgroundColor);
      if (background
        && background.alpha >= 0.65
        && (background.saturation >= 0.42 || background.luminance < 0.18)) {
        element.setAttribute(PRESERVE_ATTRIBUTE, "on");
        element = walker.nextNode();
        continue;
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
      element = walker.nextNode();
    }

    if (wasActive) {
      rootElement.setAttribute(ACTIVE_ATTRIBUTE, "on");
    }
    visualProtectionsDirty = false;
  }

  function detectNativeDarkMode() {
    const rootElement = getRootElement();
    if (!rootElement) {
      return false;
    }

    const wasActive = rootElement.getAttribute(ACTIVE_ATTRIBUTE) === "on";
    if (wasActive) {
      rootElement.removeAttribute(ACTIVE_ATTRIBUTE);
    }

    const body = document.body;
    const elements = [rootElement, body].filter(Boolean);
    const markerFound = elements.some(hasDarkMarker);
    const colorSchemeFound = elements.some(element => {
      try {
        return /\bdark\b/i.test(getComputedStyle(element).colorScheme);
      } catch {
        return false;
      }
    });
    const darkBackgroundFound = elements.some(element => {
      try {
        return isDarkColor(getComputedStyle(element).backgroundColor);
      } catch {
        return false;
      }
    });

    if (wasActive) {
      rootElement.setAttribute(ACTIVE_ATTRIBUTE, "on");
    }
    return markerFound || colorSchemeFound || darkBackgroundFound;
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
      protectedBorders: document.querySelectorAll(`[${BORDER_ATTRIBUTE}="on"]`).length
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

    if (shouldApply) {
      if (rootElement.getAttribute(ACTIVE_ATTRIBUTE) !== "on") {
        visualProtectionsDirty = true;
      }
      if (visualProtectionsDirty) {
        refreshVisualProtections();
      }
      rootElement.setAttribute(ACTIVE_ATTRIBUTE, "on");
    } else {
      rootElement.removeAttribute(ACTIVE_ATTRIBUTE);
      clearVisualProtections();
      visualProtectionsDirty = true;
    }

    reportStatus({
      enabled,
      applied: shouldApply,
      nativeDark,
      skipped: enabled && nativeDark && !forceDark,
      forced: forceDark,
      hostname: location.hostname,
      ...getVisualProtectionCounts()
    });
    resetScheduleTimer();
  }

  function queueApply() {
    if (detectionQueued || detectionTimer !== null) {
      return;
    }
    detectionQueued = true;
    detectionTimer = setTimeout(() => {
      detectionTimer = null;
      detectionQueued = false;
      applySettings();
    }, 250);
  }

  function observeThemeAttributes(element) {
    if (!element || !observer) {
      return;
    }
    observer.observe(element, {
      attributes: true,
      attributeOldValue: true
    });
  }

  function startObserver() {
    const rootElement = getRootElement();
    if (!rootElement || observer) {
      return;
    }

    observer = new MutationObserver(records => {
      const relevant = records.some(record => {
        if (record.type === "childList") {
          return true;
        }
        if (record.attributeName === ACTIVE_ATTRIBUTE) {
          return false;
        }
        if (record.attributeName === PRESERVE_ATTRIBUTE || record.attributeName === BORDER_ATTRIBUTE) {
          return false;
        }
        return record.attributeName === "class"
          || record.attributeName === "style"
          || record.attributeName.startsWith("data-");
      });
      if (relevant) {
        visualProtectionsDirty = true;
        queueApply();
      }
    });
    observeThemeAttributes(rootElement);
    observeThemeAttributes(document.body);
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }

    if (!document.body) {
      bodyObserver = new MutationObserver(() => {
        if (document.body) {
          observeThemeAttributes(document.body);
          observer.observe(document.body, { childList: true, subtree: true });
          bodyObserver.disconnect();
          bodyObserver = null;
          visualProtectionsDirty = true;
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
    visualProtectionsDirty = true;
    startObserver();
    applySettings();
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== "string") {
      return false;
    }
    if (message.type === "SEDM_SETTINGS_UPDATED" || message.type === "SEDM_UPDATE_SETTINGS") {
      receiveSettings(message.settings);
      if (message.type === "SEDM_UPDATE_SETTINGS") {
        sendResponse({ ok: true, status: currentStatus() });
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
    visualProtectionsDirty = true;
    applySettings();
  }, { once: true });
  window.addEventListener("load", () => {
    visualProtectionsDirty = true;
    applySettings();
  }, { once: true });
  window.addEventListener("pageshow", () => {
    visualProtectionsDirty = true;
    applySettings();
  });
  setTimeout(() => {
    visualProtectionsDirty = true;
    applySettings();
  }, 500);
  setTimeout(() => {
    visualProtectionsDirty = true;
    applySettings();
  }, 1500);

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
})();
