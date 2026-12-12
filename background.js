const SETTINGS_KEY = "smartEdgeDarkModeSettings";
const STORAGE_AREA_KEY = "smartEdgeDarkModeStorageArea";
const DEFAULT_SETTINGS = {
  mode: "auto",
  autoStrategy: "system",
  scheduleStart: "18:00",
  scheduleEnd: "06:00",
  overrides: {}
};

function normalizeSettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const overrides = {};

  if (source.overrides && typeof source.overrides === "object") {
    for (const [hostname, override] of Object.entries(source.overrides)) {
      if (!hostname || !override || typeof override !== "object") {
        continue;
      }

      const clean = {};
      if (typeof override.enabled === "boolean") {
        clean.enabled = override.enabled;
      }
      if (typeof override.forceDark === "boolean") {
        clean.forceDark = override.forceDark;
      }
      if (Object.keys(clean).length > 0) {
        overrides[hostname] = clean;
      }
    }
  }

  return {
    mode: source.mode === "manual" ? "manual" : "auto",
    autoStrategy: source.autoStrategy === "schedule" ? "schedule" : "system",
    scheduleStart: isValidTime(source.scheduleStart) ? source.scheduleStart : DEFAULT_SETTINGS.scheduleStart,
    scheduleEnd: isValidTime(source.scheduleEnd) ? source.scheduleEnd : DEFAULT_SETTINGS.scheduleEnd,
    overrides
  };
}

function isValidTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

async function getStorageArea() {
  try {
    const preference = await chrome.storage.local.get(STORAGE_AREA_KEY);
    if (preference[STORAGE_AREA_KEY] === "local" || !chrome.storage.sync) {
      return chrome.storage.local;
    }
    return chrome.storage.sync;
  } catch {
    return chrome.storage.local;
  }
}

async function readSettings() {
  const area = await getStorageArea();
  try {
    const stored = await area.get(SETTINGS_KEY);
    return normalizeSettings(stored[SETTINGS_KEY] || DEFAULT_SETTINGS);
  } catch {
    if (area === chrome.storage.local) {
      throw new Error("Unable to read Smart Edge Dark Mode settings.");
    }
    await chrome.storage.local.set({ [STORAGE_AREA_KEY]: "local" });
    const stored = await chrome.storage.local.get(SETTINGS_KEY);
    return normalizeSettings(stored[SETTINGS_KEY] || DEFAULT_SETTINGS);
  }
}

async function writeSettings(value) {
  const settings = normalizeSettings(value);
  const area = await getStorageArea();

  try {
    await area.set({ [SETTINGS_KEY]: settings });
    await chrome.storage.local.set({ [STORAGE_AREA_KEY]: area === chrome.storage.local ? "local" : "sync" });
  } catch (error) {
    if (area === chrome.storage.local) {
      throw error;
    }
    await chrome.storage.local.set({
      [SETTINGS_KEY]: settings,
      [STORAGE_AREA_KEY]: "local"
    });
  }

  await broadcastSettings(settings);
  return settings;
}

function isExpectedTabUnavailableError(error) {
  const message = error && typeof error.message === "string" ? error.message : String(error);
  return /No tab with id:|Receiving end does not exist|Could not establish connection/i.test(message);
}

function logTabApiError(operation, tabId, error) {
  if (!isExpectedTabUnavailableError(error)) {
    console.error(`Smart Edge Dark Mode could not ${operation} for tab ${tabId}:`, error);
  }
}

async function sendSettingsToTab(tabId, settings) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "SEDM_SETTINGS_UPDATED", settings });
  } catch (error) {
    logTabApiError("send settings", tabId, error);
  }
}

async function broadcastSettings(settings) {
  let tabs;
  try {
    tabs = await chrome.tabs.query({});
  } catch (error) {
    console.error("Smart Edge Dark Mode could not list tabs for settings broadcast:", error);
    return;
  }

  await Promise.all(tabs
    .filter(tab => typeof tab.id === "number")
    .map(tab => sendSettingsToTab(tab.id, settings)));
}

function setBadge(tabId, enabled) {
  if (typeof tabId !== "number") {
    return;
  }
  void Promise.all([
    chrome.action.setBadgeBackgroundColor({ tabId, color: "#7c5cff" }),
    chrome.action.setBadgeText({ tabId, text: enabled ? "ON" : "" })
  ]).catch(error => logTabApiError("update the badge", tabId, error));
}

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await readSettings();
  const current = await (await getStorageArea()).get(SETTINGS_KEY);
  if (!current[SETTINGS_KEY]) {
    await writeSettings({ ...DEFAULT_SETTINGS, overrides: stored.overrides });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") {
    return false;
  }

  if (message.type === "SEDM_GET_SETTINGS") {
    readSettings()
      .then(settings => sendResponse({ ok: true, settings }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "SEDM_SAVE_SETTINGS") {
    writeSettings(message.settings)
      .then(settings => sendResponse({ ok: true, settings }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "SEDM_REPORT_STATUS") {
    setBadge(sender.tab && sender.tab.id, Boolean(message.status && message.status.applied));
    return false;
  }

  return false;
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (!changes[SETTINGS_KEY]) {
    return;
  }
  getStorageArea()
    .then(area => {
      const selectedArea = area === chrome.storage.local ? "local" : "sync";
      if (areaName === selectedArea) {
        return broadcastSettings(normalizeSettings(changes[SETTINGS_KEY].newValue));
      }
    })
    .catch(error => console.error("Smart Edge Dark Mode could not sync settings:", error));
});
