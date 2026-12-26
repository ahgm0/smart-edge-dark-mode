const elements = {
  hostname: document.getElementById("hostname"),
  version: document.getElementById("version"),
  languageToggle: document.getElementById("languageToggle"),
  status: document.getElementById("status"),
  mode: document.getElementById("mode"),
  autoOptions: document.getElementById("autoOptions"),
  autoStrategy: document.getElementById("autoStrategy"),
  scheduleOptions: document.getElementById("scheduleOptions"),
  scheduleStart: document.getElementById("scheduleStart"),
  scheduleEnd: document.getElementById("scheduleEnd"),
  toggleSite: document.getElementById("toggleSite"),
  forceSite: document.getElementById("forceSite"),
  resetSite: document.getElementById("resetSite"),
  runTests: document.getElementById("runTests"),
  updateStatus: document.getElementById("updateStatus"),
  updatePublishedAt: document.getElementById("updatePublishedAt"),
  updateCheckedAt: document.getElementById("updateCheckedAt"),
  checkUpdates: document.getElementById("checkUpdates"),
  updateLink: document.getElementById("updateLink"),
  message: document.getElementById("message")
};

elements.version.textContent = chrome.runtime.getManifest().version;

const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric"
});
const DATETIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit"
});

let activeTab = null;
let hostname = "";
let unsupportedPage = false;
let settings = null;
let siteStatus = null;
let lastUpdateStatus = null;
let lastUpdateVersion = elements.version.textContent;
let hasUpdateStatus = false;
let latestSaveId = 0;

function sendRuntimeMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, response => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response || !response.ok) {
        reject(new Error(response && response.error
          ? response.error
          : window.localize("noRuntimeResponse")));
        return;
      }
      resolve(response);
    });
  });
}

function sendTabMessage(message) {
  return new Promise((resolve, reject) => {
    if (!activeTab || typeof activeTab.id !== "number") {
      reject(new Error(window.localize("tabNotFound")));
      return;
    }
    chrome.tabs.sendMessage(activeTab.id, message, { frameId: 0 }, response => {
      if (chrome.runtime.lastError) {
        reject(new Error(window.localize("contentScriptUnavailable")));
        return;
      }
      if (!response || !response.ok) {
        reject(new Error(window.localize("pageStatusReadFailed")));
        return;
      }
      resolve(response);
    });
  });
}

function showMessage(text) {
  elements.message.textContent = text || "";
}

function refreshOptions() {
  const isAuto = elements.mode.value === "auto";
  elements.autoOptions.hidden = !isAuto;
  elements.scheduleOptions.classList.toggle(
    "visible",
    isAuto && elements.autoStrategy.value === "schedule"
  );
}

function renderStatus(status) {
  siteStatus = status;
  elements.status.classList.remove("is-on", "is-skipped", "is-native");

  if (status.applied) {
    elements.status.textContent = window.localize("darkModeOn");
    elements.status.classList.add("is-on");
  } else if (status.nativeDark && !status.forced) {
    elements.status.textContent = window.localize("darkModeNative");
    elements.status.classList.add("is-skipped", "is-native");
  } else {
    elements.status.textContent = window.localize("darkModeOff");
  }

  elements.toggleSite.textContent = status.enabled
    ? window.localize("disableSite")
    : window.localize("enableSite");
  elements.forceSite.textContent = window.localize(status.forced ? "forceDarkOn" : "forceDarkOff");

  const override = settings && settings.overrides[hostname];
  elements.resetSite.hidden = !override;
}

function renderSettings() {
  elements.mode.value = settings.mode;
  elements.autoStrategy.value = settings.autoStrategy;
  elements.scheduleStart.value = settings.scheduleStart;
  elements.scheduleEnd.value = settings.scheduleEnd;
  refreshOptions();
}

function formatPopupDate(date, includeTime = false) {
  return (includeTime ? DATETIME_FORMATTER : DATE_FORMATTER).format(date);
}

function renderUpdateStatus(updateStatus, currentVersion = elements.version.textContent) {
  lastUpdateStatus = updateStatus;
  lastUpdateVersion = currentVersion;
  hasUpdateStatus = true;
  elements.updateLink.hidden = true;
  elements.updateLink.removeAttribute("href");
  elements.updatePublishedAt.hidden = true;
  elements.updatePublishedAt.textContent = "";
  elements.updateCheckedAt.textContent = "";

  if (!updateStatus) {
    elements.updateStatus.textContent = window.localize("updateUnknown");
    return;
  }

  if (updateStatus.status === "available") {
    elements.updateStatus.textContent =
      window.localize("updateAvailable", [updateStatus.latestVersion, currentVersion]);
    const homepageUrl = chrome.runtime.getManifest().homepage_url;
    if (SmartEdgeDarkMode.isTrustedReleaseUrl(updateStatus.releaseUrl, homepageUrl)) {
      elements.updateLink.href = new URL(updateStatus.releaseUrl).href;
      elements.updateLink.hidden = false;
    } else {
      elements.updateStatus.textContent = window.localize("updateBadLink");
    }
  } else if (updateStatus.status === "current") {
    elements.updateStatus.textContent = window.localize("updateCurrent", currentVersion);
  } else if (updateStatus.status === "unavailable") {
    elements.updateStatus.textContent = window.localize("updateNoRelease");
  } else if (updateStatus.status === "error") {
    elements.updateStatus.textContent = window.localize("updateFailed");
  } else {
    elements.updateStatus.textContent = window.localize("updateUnknown");
  }

  if (updateStatus.checkedAt) {
    const checkedAt = new Date(updateStatus.checkedAt);
    if (Number.isFinite(checkedAt.getTime())) {
      elements.updateCheckedAt.textContent =
        window.localize("lastChecked", formatPopupDate(checkedAt, true));
    }
  }

  if (updateStatus.status === "available" && updateStatus.publishedAt) {
    const publishedAt = new Date(updateStatus.publishedAt);
    if (Number.isFinite(publishedAt.getTime())) {
      elements.updatePublishedAt.textContent =
        window.localize("releaseDate", formatPopupDate(publishedAt));
      elements.updatePublishedAt.hidden = false;
    }
  }
}

async function initializeUpdateStatus() {
  try {
    const response = await sendRuntimeMessage({ type: "SEDM_GET_UPDATE_STATUS" });
    renderUpdateStatus(response.updateStatus, response.currentVersion);
  } catch {
    renderUpdateStatus({ status: "error" });
  }
}

async function checkForUpdatesNow() {
  elements.checkUpdates.disabled = true;
  elements.updateStatus.textContent = window.localize("updateChecking");
  elements.updateLink.hidden = true;
  try {
    const response = await sendRuntimeMessage({ type: "SEDM_CHECK_FOR_UPDATES" });
    renderUpdateStatus(response.updateStatus, response.currentVersion || elements.version.textContent);
  } catch (error) {
    renderUpdateStatus({ status: "error", checkedAt: new Date().toISOString() });
    elements.updateStatus.textContent = error.message;
  } finally {
    elements.checkUpdates.disabled = false;
  }
}

async function saveSettings(nextSettings) {
  const saveId = ++latestSaveId;
  try {
    const response = await sendRuntimeMessage({
      type: "SEDM_SAVE_SETTINGS",
      settings: nextSettings
    });
    if (saveId !== latestSaveId) {
      return;
    }
    settings = response.settings;
    renderSettings();
    const tabResponse = await sendTabMessage({
      type: "SEDM_UPDATE_SETTINGS",
      settings
    });
    if (saveId !== latestSaveId) {
      return;
    }
    renderStatus(tabResponse.status);
    showMessage("");
  } catch (error) {
    if (saveId !== latestSaveId) {
      return;
    }
    if (settings) {
      renderSettings();
    }
    showMessage(error.message);
  }
}

async function updatePageOverride(update) {
  if (!hostname || !settings) {
    return;
  }
  const overrides = { ...settings.overrides };
  const current = { ...(overrides[hostname] || {}) };
  update(current);
  if (Object.keys(current).length === 0) {
    delete overrides[hostname];
  } else {
    overrides[hostname] = current;
  }
  await saveSettings({ ...settings, overrides });
}

async function initialize() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs[0] || null;

    let pageUrl;
    try {
      pageUrl = new URL(activeTab && activeTab.url ? activeTab.url : "");
    } catch {
      pageUrl = null;
    }
    if (!pageUrl || !["http:", "https:"].includes(pageUrl.protocol) || !pageUrl.hostname) {
      unsupportedPage = true;
      elements.hostname.textContent = window.localize("unsupportedPage");
      elements.status.textContent = window.localize("httpOnly");
      elements.mode.disabled = true;
      elements.autoStrategy.disabled = true;
      elements.scheduleStart.disabled = true;
      elements.scheduleEnd.disabled = true;
      return;
    }

    hostname = pageUrl.hostname;
    unsupportedPage = false;
    elements.hostname.textContent = hostname;

    const response = await sendRuntimeMessage({ type: "SEDM_GET_SETTINGS" });
    settings = response.settings;
    renderSettings();

    const tabResponse = await sendTabMessage({ type: "SEDM_GET_STATUS" });
    renderStatus(tabResponse.status);
    elements.toggleSite.disabled = false;
    elements.forceSite.disabled = false;
  } catch (error) {
    showMessage(error.message);
  }
}

elements.mode.addEventListener("change", () => {
  if (settings) {
    refreshOptions();
    void saveSettings({ ...settings, mode: elements.mode.value });
  }
});

elements.autoStrategy.addEventListener("change", () => {
  if (settings) {
    refreshOptions();
    void saveSettings({ ...settings, autoStrategy: elements.autoStrategy.value });
  }
});

elements.scheduleStart.addEventListener("change", () => {
  if (settings) {
    void saveSettings({
      ...settings,
      scheduleStart: elements.scheduleStart.value || "18:00"
    });
  }
});

elements.scheduleEnd.addEventListener("change", () => {
  if (settings) {
    void saveSettings({
      ...settings,
      scheduleEnd: elements.scheduleEnd.value || "06:00"
    });
  }
});

elements.toggleSite.addEventListener("click", () => {
  if (!siteStatus) {
    return;
  }
  void updatePageOverride(override => {
    override.enabled = !siteStatus.enabled;
    if (!override.enabled) {
      override.forceDark = false;
    }
  });
});

elements.forceSite.addEventListener("click", () => {
  if (!siteStatus) {
    return;
  }
  void updatePageOverride(override => {
    override.forceDark = !siteStatus.forced;
    if (override.forceDark) {
      override.enabled = true;
    }
  });
});

elements.resetSite.addEventListener("click", () => {
  if (settings && hostname) {
    const overrides = { ...settings.overrides };
    delete overrides[hostname];
    void saveSettings({ ...settings, overrides });
  }
});

elements.runTests.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("tests/runner.html") }, () => {
    if (chrome.runtime.lastError) {
      showMessage(window.localize("openTestRunnerFailed"));
    }
  });
});

elements.checkUpdates.addEventListener("click", () => {
  void checkForUpdatesNow();
});

elements.languageToggle.addEventListener("click", async () => {
  elements.languageToggle.disabled = true;
  const nextLanguage = window.getInterfaceLanguage() === "vi" ? "en" : "vi";
  try {
    await window.setInterfaceLanguage(nextLanguage);
    showMessage("");
  } catch (error) {
    console.error("Could not change the interface language.", error);
    showMessage(window.localize("languageChangeFailed"));
  } finally {
    elements.languageToggle.disabled = false;
  }
});

window.addEventListener("smart-edge-language-changed", () => {
  // hostname and status are dynamic values, but they also carry data-i18n for
  // their initial loading labels. Restore the live values after applyLanguage
  // updates the static labels so changing language never resets the current
  // site to "Loading...".
  elements.hostname.textContent = hostname
    || (unsupportedPage ? window.localize("unsupportedPage") : window.localize("loading"));
  if (siteStatus) {
    renderStatus(siteStatus);
  } else {
    elements.status.textContent = window.localize(unsupportedPage ? "httpOnly" : "checkingPage");
  }
  if (hasUpdateStatus) {
    renderUpdateStatus(lastUpdateStatus, lastUpdateVersion);
  }
});

window.localizationReady.then(() => {
  void initializeUpdateStatus();
  void initialize();
}).catch(error => {
  console.error("Could not initialize the interface language.", error);
  showMessage(window.localize("languageLoadFailed"));
  void initializeUpdateStatus();
  void initialize();
});
