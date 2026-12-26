importScripts("shared.js");

const SETTINGS_KEY = "smartEdgeDarkModeSettings";
const SETTINGS_CACHE_KEY = "smartEdgeDarkModeSettingsCache";
const STORAGE_AREA_KEY = "smartEdgeDarkModeStorageArea";
const UPDATE_STATUS_KEY = "smartEdgeDarkModeUpdateStatus";
const UPDATE_NOTICE_KEY = "smartEdgeDarkModeUpdateNotice";
const UPDATE_NOTICE_TAB_KEY = "smartEdgeDarkModeNoticeTabId";
const UPDATE_NOTICE_PAGE = "update-notice.html";
const UPDATE_CHECK_ALARM = "smartEdgeDarkModeUpdateCheck";
const UPDATE_CHECK_INTERVAL_MINUTES = 24 * 60;
const DEFAULT_UPDATE_NOTICE_CLOSE_MS = 30_000;

const configuredCloseMs = Number(globalThis.SmartEdgeDarkMode?.UPDATE_NOTICE_CLOSE_MS);
const UPDATE_NOTICE_CLOSE_MS = Number.isFinite(configuredCloseMs) && configuredCloseMs > 0
  ? configuredCloseMs
  : DEFAULT_UPDATE_NOTICE_CLOSE_MS;

const DEFAULT_SETTINGS = {
  ...SmartEdgeDarkMode.DEFAULT_SETTINGS,
  overrides: {}
};

const RELEASE_API_URL = SmartEdgeDarkMode.getReleaseApiUrl(
  chrome.runtime.getManifest().homepage_url
);
const RELEASE_API_BASE_URL = RELEASE_API_URL.replace(/\/releases\/latest\/?$/, "/releases");
const REPOSITORY_PATH = new URL(RELEASE_API_URL).pathname
  .replace(/^\/repos/, "")
  .replace(/\/releases\/latest\/?$/, "");
const RELEASE_PAGE_BASE_URL = `https://github.com${REPOSITORY_PATH}/releases/tag/`;
const pendingSettingsBroadcasts = new Map();
let cachedNoticeTabInfo;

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

function trackPendingBroadcast(serialized) {
  pendingSettingsBroadcasts.set(
    serialized,
    (pendingSettingsBroadcasts.get(serialized) || 0) + 1
  );
}

function consumePendingBroadcast(serialized) {
  const count = pendingSettingsBroadcasts.get(serialized) || 0;
  if (count <= 0) {
    return false;
  }
  if (count === 1) {
    pendingSettingsBroadcasts.delete(serialized);
  } else {
    pendingSettingsBroadcasts.set(serialized, count - 1);
  }
  return true;
}

async function writeSettings(value) {
  const settings = normalizeSettings(value);
  const area = await getStorageArea();
  const serialized = JSON.stringify(settings);
  trackPendingBroadcast(serialized);

  try {
    if (area === chrome.storage.local) {
      await chrome.storage.local.set({
        [SETTINGS_KEY]: settings,
        [STORAGE_AREA_KEY]: "local",
        [SETTINGS_CACHE_KEY]: settings
      });
    } else {
      await area.set({ [SETTINGS_KEY]: settings });
      await chrome.storage.local.set({
        [STORAGE_AREA_KEY]: "sync",
        [SETTINGS_CACHE_KEY]: settings
      });
    }
  } catch (error) {
    if (area === chrome.storage.local) {
      consumePendingBroadcast(serialized);
      throw error;
    }

    try {
      await chrome.storage.local.set({
        [SETTINGS_KEY]: settings,
        [STORAGE_AREA_KEY]: "local",
        [SETTINGS_CACHE_KEY]: settings
      });
    } catch (fallbackError) {
      consumePendingBroadcast(serialized);
      throw fallbackError;
    }
  }

  await updateActiveTabs(settings);
  return settings;
}

function isExpectedTabUnavailableError(error) {
  const message = error && typeof error.message === "string"
    ? error.message
    : String(error);

  return /No tab with id:|Receiving end does not exist|Could not establish connection|The tab was closed|Frame with ID \d+ (?:was removed|is showing error page)/i.test(message);
}

function logTabApiError(operation, tabId, error) {
  if (!isExpectedTabUnavailableError(error)) {
    console.error(`Smart Edge Dark Mode could not ${operation} for tab ${tabId}:`, error);
  }
}

async function sendSettingsToTab(tabId, settings) {
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: "SEDM_SETTINGS_UPDATED",
      settings
    });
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

function setBadge(tabId, status) {
  if (typeof tabId !== "number") {
    return;
  }

  const applied = Boolean(status && status.applied);
  const nativeDark = Boolean(status && status.nativeDark && status.skipped);
  const tasks = applied || nativeDark
    ? [
      chrome.action.setBadgeBackgroundColor({
        tabId,
        color: applied ? "#7c5cff" : "#2f9e5b"
      }),
      chrome.action.setBadgeText({
        tabId,
        text: applied ? "ON" : String.fromCharCode(0x2713)
      })
    ]
    : [chrome.action.setBadgeText({ tabId, text: "" })];

  void Promise.all(tasks).catch(error => logTabApiError("update the badge", tabId, error));
}

function parseUpdateVersion(value) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().replace(/^v/i, "");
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

async function fetchGitHubRelease(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    return await fetch(url, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store",
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

function getReleasePageUrl(tag) {
  return `${RELEASE_PAGE_BASE_URL}${encodeURIComponent(tag)}`;
}

async function fetchLatestRelease(checkedAt) {
  const response = await fetchGitHubRelease(RELEASE_API_URL);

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
  const rawTag = release && typeof release.tag_name === "string" ? release.tag_name.trim() : "";
  const latestParts = parseUpdateVersion(rawTag);
  const currentVersion = chrome.runtime.getManifest().version;
  const currentParts = parseUpdateVersion(currentVersion);

  if (!latestParts || !currentParts) {
    throw new Error("The current or published extension version is invalid.");
  }

  const latestVersion = rawTag.replace(/^v/i, "");

  return {
    status: compareUpdateVersions(latestParts, currentParts) > 0 ? "available" : "current",
    currentVersion,
    latestVersion,
    releaseUrl: getReleasePageUrl(rawTag),
    publishedAt: typeof release.published_at === "string"
      && Number.isFinite(Date.parse(release.published_at))
      ? release.published_at
      : null,
    notes: extractReleaseNotes(release && release.body),
    checkedAt
  };
}

/**
 * Load only the GitHub release whose tag matches the installed extension version.
 * The latest-release endpoint must not be used for an update notice: it can point
 * to an older tag when a local/dev build is ahead of the published release.
 */
async function fetchReleaseForVersion(version) {
  const targetParts = parseUpdateVersion(version);
  if (!targetParts || !RELEASE_API_BASE_URL) {
    return null;
  }

  const normalizedVersion = version.trim().replace(/^v/i, "");
  const tagCandidates = [`v${normalizedVersion}`, normalizedVersion];

  for (const tag of tagCandidates) {
    const url = `${RELEASE_API_BASE_URL}/tags/${encodeURIComponent(tag)}`;
    const response = await fetchGitHubRelease(url);

    if (response.status === 404) {
      continue;
    }

    if (!response.ok) {
      throw new Error(`GitHub release ${tag} returned HTTP ${response.status}.`);
    }

    const release = await response.json();
    if (!release || release.draft || release.prerelease) {
      continue;
    }

    const actualTag = typeof release.tag_name === "string" ? release.tag_name.trim() : "";
    const releaseParts = parseUpdateVersion(actualTag);
    if (!releaseParts || compareUpdateVersions(releaseParts, targetParts) !== 0) {
      continue;
    }

    const body = typeof release.body === "string" ? release.body.trim() : "";

    return {
      releaseVersion: actualTag.replace(/^v/i, ""),
      releaseTag: actualTag,
      releaseUrl: getReleasePageUrl(actualTag),
      body,
      notes: extractReleaseNotes(body),
      publishedAt: typeof release.published_at === "string"
        && Number.isFinite(Date.parse(release.published_at))
        ? release.published_at
        : null
    };
  }

  return null;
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
    updateCheckPromise = performUpdateCheck().finally(() => {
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

async function getNoticeTabInfo() {
  if (cachedNoticeTabInfo !== undefined) {
    return cachedNoticeTabInfo;
  }
  const stored = await chrome.storage.local.get(UPDATE_NOTICE_TAB_KEY);
  const info = stored[UPDATE_NOTICE_TAB_KEY];
  cachedNoticeTabInfo = info && typeof info.tabId === "number" ? info : null;
  return cachedNoticeTabInfo;
}

async function clearNoticeTabReference(tabId) {
  if (typeof tabId !== "number") {
    return;
  }

  try {
    const info = await getNoticeTabInfo();
    if (info && info.tabId === tabId) {
      cachedNoticeTabInfo = null;
      await chrome.storage.local.remove(UPDATE_NOTICE_TAB_KEY);
    }
  } catch (error) {
    console.error("Smart Edge Dark Mode could not clear update notice tab state:", error);
  }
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
    await clearNoticeTabReference(tabId);
  }
}

async function cleanupExpiredNoticeTab() {
  try {
    const info = await getNoticeTabInfo();
    if (!info) {
      return;
    }

    if (!Number.isFinite(info.closeAt) || Date.now() >= info.closeAt) {
      await closeNoticeTabById(info.tabId);
    }
  } catch (error) {
    console.error("Smart Edge Dark Mode could not clean up the update notice tab:", error);
  }
}

async function openUpdateNoticeTab(version) {
  const baseUrl = chrome.runtime.getURL(UPDATE_NOTICE_PAGE);
  const url = `${baseUrl}?v=${encodeURIComponent(version)}`;
  const tab = await chrome.tabs.create({ url, active: true });

  if (tab && typeof tab.id === "number") {
    const info = {
      tabId: tab.id,
      closeAt: Date.now() + UPDATE_NOTICE_CLOSE_MS
    };
    cachedNoticeTabInfo = info;
    try {
      await chrome.storage.local.set({ [UPDATE_NOTICE_TAB_KEY]: info });
    } catch (error) {
      // The notice page has its own timer, so failure to store the tab ID is non-fatal.
      console.error("Smart Edge Dark Mode could not store update notice tab state:", error);
    }
  }

  return tab;
}

chrome.runtime.onInstalled.addListener(async details => {
  try {
    void scheduleUpdateCheck().catch(logAutomaticUpdateCheckError);

    const storedSettings = await readSettings();
    const settingsArea = await getStorageArea();
    const currentSettings = await settingsArea.get(SETTINGS_KEY);

    if (!currentSettings[SETTINGS_KEY]) {
      await writeSettings({ ...DEFAULT_SETTINGS, overrides: storedSettings.overrides });
    } else {
      await cacheSettingsForStartup(storedSettings);
    }

    if (!details || details.reason !== "update") {
      void checkForUpdates().catch(logAutomaticUpdateCheckError);
      return;
    }

    const currentVersion = chrome.runtime.getManifest().version;
    const previousVersion = details.previousVersion || "";
    const noticeStore = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
    const previousNotice = noticeStore[UPDATE_NOTICE_KEY];

    const shouldOpenNotice = !previousNotice
      || previousNotice.version !== currentVersion
      || previousNotice.previousVersion !== previousVersion
      || previousNotice.shown !== true;

    if (!shouldOpenNotice) {
      void checkForUpdates().catch(logAutomaticUpdateCheckError);
      return;
    }

    const [latestResult, exactResult] = await Promise.allSettled([
      checkForUpdates(),
      fetchReleaseForVersion(currentVersion)
    ]);

    const latestRelease = latestResult.status === "fulfilled" ? latestResult.value : null;
    if (latestResult.status === "rejected") {
      logAutomaticUpdateCheckError(latestResult.reason);
    }

    const exactRelease = exactResult.status === "fulfilled" ? exactResult.value : null;
    if (exactResult.status === "rejected") {
      // Keep the update notice usable even when GitHub is temporarily unavailable.
      console.error("Smart Edge Dark Mode could not load the changelog for this version:", exactResult.reason);
    }

    const notice = {
      version: currentVersion,
      previousVersion,
      releaseVersion: exactRelease ? exactRelease.releaseVersion : "",
      releaseTag: exactRelease ? exactRelease.releaseTag : "",
      releaseUrl: exactRelease ? exactRelease.releaseUrl : "",
      body: exactRelease ? exactRelease.body : "",
      notes: exactRelease ? exactRelease.notes : [],
      changelogAvailable: Boolean(exactRelease),
      latestPublishedVersion: latestRelease && latestRelease.latestVersion
        ? latestRelease.latestVersion
        : "",
      shown: true,
      updatedAt: Date.now()
    };

    // Write once, before creating the tab. The notice page removes this item after
    // reading it; writing it again after tabs.create would reintroduce stale state.
    await chrome.storage.local.set({ [UPDATE_NOTICE_KEY]: notice });

    try {
      await openUpdateNoticeTab(currentVersion);
    } catch (error) {
      await chrome.storage.local.remove(UPDATE_NOTICE_KEY);
      console.error("Smart Edge Dark Mode could not open update notice tab:", error);
    }
  } catch (error) {
    console.error("Smart Edge Dark Mode failed during onInstalled setup:", error);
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

chrome.tabs.onRemoved.addListener(tabId => {
  void clearNoticeTabReference(tabId);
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
        sendResponse({
          ok: false,
          error: chrome.i18n.getMessage("updateStatusLoadFailed")
        });
      });
    return true;
  }

  if (message.type === "SEDM_CHECK_FOR_UPDATES") {
    checkForUpdates()
      .then(updateStatus => sendResponse({
        ok: true,
        updateStatus,
        currentVersion: chrome.runtime.getManifest().version
      }))
      .catch(error => {
        console.error("Smart Edge Dark Mode could not check for updates:", error);
        sendResponse({ ok: false, error: chrome.i18n.getMessage("updateFailed") });
      });
    return true;
  }

  if (message.type === "SEDM_REPORT_STATUS") {
    if (typeof sender.frameId === "number" && sender.frameId !== 0) {
      return false;
    }
    setBadge(sender.tab && sender.tab.id, message.status);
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
      if (areaName !== selectedArea) {
        return;
      }

      const settings = normalizeSettings(changes[SETTINGS_KEY].newValue);
      const serialized = JSON.stringify(settings);

      if (consumePendingBroadcast(serialized)) {
        return;
      }

      await cacheSettingsForStartup(settings);
      await updateActiveTabs(settings);
    })
    .catch(error => console.error("Smart Edge Dark Mode could not sync settings:", error));
});
