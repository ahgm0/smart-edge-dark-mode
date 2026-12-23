importScripts("shared.js");

const SETTINGS_KEY = "smartEdgeDarkModeSettings";
const SETTINGS_CACHE_KEY = "smartEdgeDarkModeSettingsCache";
const STORAGE_AREA_KEY = "smartEdgeDarkModeStorageArea";
const UPDATE_STATUS_KEY = "smartEdgeDarkModeUpdateStatus";
const UPDATE_NOTICE_KEY = "smartEdgeDarkModeUpdateNotice";
const UPDATE_NOTICE_TAB_KEY = "smartEdgeDarkModeNoticeTabId";
const UPDATE_NOTICE_PAGE = "update-notice.html";
const UPDATE_NOTICE_CLOSE_MS = SmartEdgeDarkMode.UPDATE_NOTICE_CLOSE_MS;
const UPDATE_CHECK_ALARM = "smartEdgeDarkModeUpdateCheck";
const UPDATE_CHECK_INTERVAL_MINUTES = 24 * 60;
const DEFAULT_SETTINGS = {
  ...SmartEdgeDarkMode.DEFAULT_SETTINGS,
  overrides: {}
};
const RELEASE_API_URL = SmartEdgeDarkMode.getReleaseApiUrl(
  chrome.runtime.getManifest().homepage_url
);
let pendingSettingsBroadcast = null;

function normalizeSettings(value) {
  return SmartEdgeDarkMode.normalizeSettings(value);
}

async function cacheSettingsForStartup(settings) {
  try {
    await chrome.storage.local.set({ [SETTINGS_CACHE_KEY]: settings });
  } catch (error) {
    console.error("Smart Edge Dark Mode could not cache settings for startup:", error);
  }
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
      throw new Error(chrome.i18n.getMessage("settingsReadFailed"));
    }
    await chrome.storage.local.set({ [STORAGE_AREA_KEY]: "local" });
    const stored = await chrome.storage.local.get(SETTINGS_KEY);
    return normalizeSettings(stored[SETTINGS_KEY] || DEFAULT_SETTINGS);
  }
}

async function writeSettings(value) {
  const settings = normalizeSettings(value);
  const area = await getStorageArea();
  pendingSettingsBroadcast = JSON.stringify(settings);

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

  await cacheSettingsForStartup(settings);
  await updateActiveTabs(settings);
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

async function updateActiveTabs(settings) {
  let tabs;
  try {
    tabs = await chrome.tabs.query({ active: true });
  } catch (error) {
    console.error("Smart Edge Dark Mode could not list tabs for settings broadcast:", error);
    return;
  }

  await Promise.all(tabs
    .filter(tab => typeof tab.id === "number")
    .map(tab => sendSettingsToTab(tab.id, settings)));
}

async function updateActivatedTab(tabId) {
  if (typeof tabId !== "number") {
    return;
  }
  try {
    await sendSettingsToTab(tabId, await readSettings());
  } catch (error) {
    console.error("Smart Edge Dark Mode could not refresh the active tab:", error);
  }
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

function parseUpdateVersion(value) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.replace(/^v/i, "");
  if (!/^\d+(?:\.\d+){1,3}$/.test(normalized)) {
    return null;
  }

  const parts = normalized.split(".").map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

function compareUpdateVersions(left, right) {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (left[index] || 0) - (right[index] || 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return 0;
}

function extractReleaseNotes(body) {
  if (typeof body !== "string" || !body.trim()) {
    return [];
  }
  return body
    .split(/\r?\n/)
    .map(line => line.replace(/^\s*[-*#]+\s*/, "").replace(/[`*_~]/g, "").trim())
    .filter(line => line.length > 0 && !/^https?:\/\//i.test(line))
    .slice(0, 5);
}

async function fetchLatestRelease(checkedAt) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  let response;

  try {
    response = await fetch(RELEASE_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store",
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 404) {
    return {
      status: "unavailable",
      currentVersion: chrome.runtime.getManifest().version,
      notes: [],
      checkedAt
    };
  }
  
  if (!response.ok) {
    throw new Error(`GitHub Releases returned HTTP ${response.status}.`);
  }

  const release = await response.json();
  const latestParts = parseUpdateVersion(release && release.tag_name);
  const currentVersion = chrome.runtime.getManifest().version;
  const currentParts = parseUpdateVersion(currentVersion);
  if (!latestParts || !currentParts) {
    throw new Error("The current or published extension version is invalid.");
  }

  const tag = release.tag_name;
  const latestVersion = tag.replace(/^v/i, "");
  return {
    status: compareUpdateVersions(latestParts, currentParts) > 0 ? "available" : "current",
    currentVersion,
    latestVersion,
    releaseUrl: `https://github.com/ahgm0/smart-edge-dark-mode/releases/tag/${encodeURIComponent(tag)}`,
    publishedAt: typeof release.published_at === "string" && Number.isFinite(Date.parse(release.published_at))
      ? release.published_at
      : null,
    notes: extractReleaseNotes(release && release.body),
    checkedAt
  };
}

async function performUpdateCheck() {
  const checkedAt = new Date().toISOString();
  let updateStatus;

  try {
    updateStatus = await fetchLatestRelease(checkedAt);
  } catch (error) {
    try {
      await chrome.storage.local.set({
        [UPDATE_STATUS_KEY]: {
          status: "error",
          currentVersion: chrome.runtime.getManifest().version,
          notes: [],
          checkedAt
        }
      });
    } catch (storageError) {
      console.error("Smart Edge Dark Mode could not save update-check status:", storageError);
    }
    throw error;
  }

  await chrome.storage.local.set({ [UPDATE_STATUS_KEY]: updateStatus });
  return updateStatus;
}

let updateCheckPromise = null;
function checkForUpdates() {
  if (!updateCheckPromise) {
    updateCheckPromise = performUpdateCheck()
      .finally(() => {
        updateCheckPromise = null;
      });
  }
  return updateCheckPromise;
}

async function scheduleUpdateCheck() {
  await chrome.alarms.create(UPDATE_CHECK_ALARM, {
    delayInMinutes: UPDATE_CHECK_INTERVAL_MINUTES,
    periodInMinutes: UPDATE_CHECK_INTERVAL_MINUTES
  });
}

async function checkForUpdatesIfStale() {
  const stored = await chrome.storage.local.get(UPDATE_STATUS_KEY);
  const updateStatus = stored[UPDATE_STATUS_KEY];
  const currentVersion = chrome.runtime.getManifest().version;
  const checkedAt = updateStatus && Date.parse(updateStatus.checkedAt);
  const age = Date.now() - checkedAt;
  if (!updateStatus
    || updateStatus.currentVersion !== currentVersion
    || !Number.isFinite(checkedAt)
    || age < 0
    || age >= UPDATE_CHECK_INTERVAL_MINUTES * 60 * 1000) {
    return checkForUpdates();
  }
  return updateStatus;
}

function logAutomaticUpdateCheckError(error) {
  console.error("Smart Edge Dark Mode could not check for updates:", error);
}

async function closeNoticeTabById(tabId) {
  if (typeof tabId !== "number") {
    return;
  }
  try {
    await chrome.tabs.remove(tabId);
  } catch (error) {
    logTabApiError("close update notice tab", tabId, error);
  } finally {
    try {
      const stored = await chrome.storage.local.get(UPDATE_NOTICE_TAB_KEY);
      if (stored[UPDATE_NOTICE_TAB_KEY] && stored[UPDATE_NOTICE_TAB_KEY].tabId === tabId) {
        await chrome.storage.local.remove(UPDATE_NOTICE_TAB_KEY);
      }
    } catch {
      // Bỏ qua lỗi dọn state
    }
  }
}

async function cleanupExpiredNoticeTab() {
  try {
    const stored = await chrome.storage.local.get(UPDATE_NOTICE_TAB_KEY);
    const info = stored[UPDATE_NOTICE_TAB_KEY];
    if (!info || typeof info.tabId !== "number") {
      return;
    }
    if (Date.now() >= info.closeAt) {
      await closeNoticeTabById(info.tabId);
    }
  } catch {
    // Bỏ qua
  }
}

async function openUpdateNoticeTab(version) {
  const baseUrl = chrome.runtime.getURL(UPDATE_NOTICE_PAGE);
  const url = version ? `${baseUrl}?v=${encodeURIComponent(version)}` : baseUrl;

  // Luôn mở 1 tab mới ngay trong cửa sổ hiện tại
  const tab = await chrome.tabs.create({ url, active: true });

  if (tab && typeof tab.id === "number") {
    await chrome.storage.local.set({
      [UPDATE_NOTICE_TAB_KEY]: {
        tabId: tab.id,
        closeAt: Date.now() + UPDATE_NOTICE_CLOSE_MS
      }
    });

    setTimeout(() => {
      void closeNoticeTabById(tab.id);
    }, UPDATE_NOTICE_CLOSE_MS);
  }
}

chrome.runtime.onInstalled.addListener(async details => {
  void scheduleUpdateCheck().catch(logAutomaticUpdateCheckError);

  let latestRelease = null;
  try {
    latestRelease = await checkForUpdates();
  } catch (error) {
    logAutomaticUpdateCheckError(error);
  }

  const stored = await readSettings();
  const current = await (await getStorageArea()).get(SETTINGS_KEY);
  if (!current[SETTINGS_KEY]) {
    await writeSettings({ ...DEFAULT_SETTINGS, overrides: stored.overrides });
  } else {
    await cacheSettingsForStartup(stored);
  }

  if (details && details.reason === "update") {
  const currentVersion = chrome.runtime.getManifest().version;
  const previousVersion = details.previousVersion || "";
  const noticeStore = await chrome.storage.local.get([UPDATE_NOTICE_KEY, UPDATE_STATUS_KEY]);
  const prevNotice = noticeStore[UPDATE_NOTICE_KEY];
  const cachedRelease = latestRelease || noticeStore[UPDATE_STATUS_KEY];

  const shouldOpen = !prevNotice
    || prevNotice.version !== currentVersion
    || prevNotice.previousVersion !== previousVersion
    || !prevNotice.shown;

  if (shouldOpen) {
    const notes = cachedRelease && Array.isArray(cachedRelease.notes)
      ? cachedRelease.notes
      : [];
    const releaseUrl = cachedRelease && typeof cachedRelease.releaseUrl === "string"
      ? cachedRelease.releaseUrl
      : "";

    await chrome.storage.local.set({
      [UPDATE_NOTICE_KEY]: {
        version: currentVersion,
        previousVersion,
        notes,
        releaseUrl,
        shown: false,
        updatedAt: Date.now()
      }
    });

    try {
      await openUpdateNoticeTab(currentVersion, previousVersion, notes, releaseUrl);
      await chrome.storage.local.set({
        [UPDATE_NOTICE_KEY]: {
          version: currentVersion,
          previousVersion,
          notes,
          releaseUrl,
          shown: true,
          updatedAt: Date.now()
        }
      });
    } catch (error) {
      console.error("Smart Edge Dark Mode could not open update notice tab:", error);
    }
  }
}
});

chrome.runtime.onStartup.addListener(() => {
  void cleanupExpiredNoticeTab();
  void scheduleUpdateCheck()
    .then(checkForUpdatesIfStale)
    .catch(logAutomaticUpdateCheckError);
});

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === UPDATE_CHECK_ALARM) {
    void checkForUpdates().catch(logAutomaticUpdateCheckError);
  }
});

chrome.tabs.onActivated.addListener(activeInfo => {
  void cleanupExpiredNoticeTab();
  void updateActivatedTab(activeInfo.tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") {
    return false;
  }

  if (message.type === "SEDM_GET_SETTINGS") {
    readSettings()
      .then(async settings => {
        await cacheSettingsForStartup(settings);
        sendResponse({ ok: true, settings });
      })
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "SEDM_SAVE_SETTINGS") {
    writeSettings(message.settings)
      .then(settings => sendResponse({ ok: true, settings }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "SEDM_GET_UPDATE_STATUS") {
    checkForUpdatesIfStale()
      .then(updateStatus => sendResponse({
        ok: true,
        updateStatus,
        currentVersion: chrome.runtime.getManifest().version
      }))
      .catch(error => {
        console.error("Smart Edge Dark Mode could not load update-check status:", error);
        sendResponse({ ok: false, error: chrome.i18n.getMessage("updateStatusLoadFailed") });
      });
    return true;
  }

  if (message.type === "SEDM_CHECK_FOR_UPDATES") {
    checkForUpdates()
      .then(updateStatus => sendResponse({ ok: true, updateStatus }))
      .catch(error => {
        console.error("Smart Edge Dark Mode could not check for updates:", error);
        sendResponse({ ok: false, error: chrome.i18n.getMessage("updateFailed") });
      });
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
    .then(async area => {
      const selectedArea = area === chrome.storage.local ? "local" : "sync";
      if (areaName === selectedArea) {
        const settings = normalizeSettings(changes[SETTINGS_KEY].newValue);
        await cacheSettingsForStartup(settings);
        const serialized = JSON.stringify(settings);
        if (serialized === pendingSettingsBroadcast) {
          pendingSettingsBroadcast = null;
          return;
        }
        return updateActiveTabs(settings);
      }
    })
    .catch(error => console.error("Smart Edge Dark Mode could not sync settings:", error));
});
