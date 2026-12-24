const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const backgroundSource = fs.readFileSync(
  path.join(__dirname, "..", "background.js"),
  "utf8"
);
const sharedSource = fs.readFileSync(
  path.join(__dirname, "..", "shared.js"),
  "utf8"
);
const UPDATE_STATUS_KEY = "smartEdgeDarkModeUpdateStatus";
const SETTINGS_CACHE_KEY = "smartEdgeDarkModeSettingsCache";

function createHarness(fetchImplementation, activeTabs = []) {
  const messageListeners = [];
  const sentTabMessages = [];
  let activatedTabListener;
  let removedTabListener;
  let storageChangedListener;
  const storedValues = {};
  const storageArea = {
    async get(key) {
      return { [key]: storedValues[key] };
    },
    async set(values) {
      Object.assign(storedValues, values);
    }
  };
  const chrome = {
    runtime: {
      getManifest: () => ({
        version: "1.4.2",
        homepage_url: "https://github.com/ahgm0/smart-edge-dark-mode"
      }),
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: {
        addListener(listener) {
          messageListeners.push(listener);
        }
      }
    },
    i18n: {
      getMessage: key => key
    },
    storage: {
      local: storageArea,
      sync: storageArea,
      onChanged: {
        addListener(listener) {
          storageChangedListener = listener;
        }
      }
    },
    alarms: {
      create: async () => {},
      onAlarm: { addListener() {} }
    },
    tabs: {
      async query(queryInfo) {
        return activeTabs.filter(tab => !queryInfo.active || tab.active);
      },
      async sendMessage(tabId, message) {
        sentTabMessages.push({ tabId, message });
      },
      onActivated: {
        addListener(listener) {
          activatedTabListener = listener;
        }
      },
      onRemoved: {
        addListener(listener) {
          removedTabListener = listener;
        }
      }
    }
  };

  const context = {
    AbortController,
    chrome,
    clearTimeout,
    console,
    fetch: fetchImplementation,
    setTimeout,
    URL
  };
  context.importScripts = filename => {
    assert.equal(filename, "shared.js");
    vm.runInNewContext(sharedSource, context);
  };
  vm.runInNewContext(backgroundSource, context);

  return {
    storedValues,
    sentTabMessages,
    activateTab(tabId) {
      activatedTabListener({ tabId });
    },
    removeTab(tabId) {
      removedTabListener(tabId);
    },
    notifySettingsChanged(settings, areaName = "local") {
      storageChangedListener({
        smartEdgeDarkModeSettings: { newValue: settings }
      }, areaName);
    },
    sendMessage(message) {
      return new Promise(resolve => {
        const keepAlive = messageListeners[0](message, {}, resolve);
        if (!keepAlive) {
          resolve(null);
        }
      });
    }
  };
}

function releaseResponse(tagName, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return { tag_name: tagName, published_at: "2026-12-13T00:00:00Z" };
    }
  };
}

test("reports a newer GitHub release and stores its trusted release link", async () => {
  const harness = createHarness(async () => releaseResponse("v1.10.0"));

  const response = await harness.sendMessage({ type: "SEDM_CHECK_FOR_UPDATES" });

  assert.equal(response.ok, true);
  assert.equal(response.updateStatus.status, "available");
  assert.equal(response.updateStatus.latestVersion, "1.10.0");
  assert.equal(
    response.updateStatus.releaseUrl,
    "https://github.com/ahgm0/smart-edge-dark-mode/releases/tag/v1.10.0"
  );
  assert.equal(harness.storedValues[UPDATE_STATUS_KEY].status, "available");
});

test("checks for updates when the popup requests a missing or stale status", async () => {
  let fetchCount = 0;
  const harness = createHarness(async () => {
    fetchCount += 1;
    return releaseResponse("1.5.0");
  });

  const response = await harness.sendMessage({ type: "SEDM_GET_UPDATE_STATUS" });

  assert.equal(response.ok, true);
  assert.equal(response.updateStatus.status, "available");
  assert.equal(response.updateStatus.latestVersion, "1.5.0");
  assert.equal(fetchCount, 1);
});

test("reports the installed version as current when it matches the latest release", async () => {
  const harness = createHarness(async () => releaseResponse("1.4.2"));

  const response = await harness.sendMessage({ type: "SEDM_CHECK_FOR_UPDATES" });

  assert.equal(response.ok, true);
  assert.equal(response.updateStatus.status, "current");
});

test("serves settings and writes a local startup snapshot", async () => {
  const harness = createHarness(async () => releaseResponse("1.4.2"));

  const response = await harness.sendMessage({ type: "SEDM_GET_SETTINGS" });

  assert.equal(response.ok, true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.storedValues[SETTINGS_CACHE_KEY])),
    JSON.parse(JSON.stringify(response.settings))
  );
});

test("reports an unavailable release separately from a failed check", async () => {
  const harness = createHarness(async () => releaseResponse("", 404));

  const response = await harness.sendMessage({ type: "SEDM_CHECK_FOR_UPDATES" });

  assert.equal(response.ok, true);
  assert.equal(response.updateStatus.status, "unavailable");
});

test("rejects malformed release tags and records a failed check", async () => {
  const harness = createHarness(async () => releaseResponse("latest"));

  const response = await harness.sendMessage({ type: "SEDM_CHECK_FOR_UPDATES" });

  assert.equal(response.ok, false);
  assert.equal(harness.storedValues[UPDATE_STATUS_KEY].status, "error");
});

test("updates active tabs on save and inactive tabs on activation", async () => {
  const harness = createHarness(
    async () => releaseResponse("1.3.0"),
    [{ id: 3, active: true }, { id: 4, active: true }, { id: 5, active: false }]
  );

  const response = await harness.sendMessage({
    type: "SEDM_SAVE_SETTINGS",
    settings: { mode: "manual", overrides: {} }
  });

  assert.equal(response.ok, true);
  assert.deepEqual(harness.sentTabMessages.map(message => message.tabId), [3, 4]);
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.storedValues[SETTINGS_CACHE_KEY])),
    JSON.parse(JSON.stringify(response.settings))
  );

  harness.sentTabMessages.length = 0;
  harness.notifySettingsChanged(response.settings);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(harness.sentTabMessages, []);

  harness.activateTab(5);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(harness.sentTabMessages.map(message => message.tabId), [5]);
});
