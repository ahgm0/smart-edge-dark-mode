const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const backgroundSource = fs.readFileSync(
  path.join(__dirname, "..", "background.js"),
  "utf8"
);
const UPDATE_STATUS_KEY = "smartEdgeDarkModeUpdateStatus";

function createHarness(fetchImplementation) {
  const messageListeners = [];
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
      getManifest: () => ({ version: "1.3.0" }),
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
      onChanged: { addListener() {} }
    },
    alarms: {
      create: async () => {},
      onAlarm: { addListener() {} }
    }
  };

  vm.runInNewContext(backgroundSource, {
    AbortController,
    chrome,
    clearTimeout,
    console,
    fetch: fetchImplementation,
    setTimeout
  });

  return {
    storedValues,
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
    return releaseResponse("1.4.0");
  });

  const response = await harness.sendMessage({ type: "SEDM_GET_UPDATE_STATUS" });

  assert.equal(response.ok, true);
  assert.equal(response.updateStatus.status, "available");
  assert.equal(fetchCount, 1);
});

test("reports the installed version as current when it matches the latest release", async () => {
  const harness = createHarness(async () => releaseResponse("1.3.0"));

  const response = await harness.sendMessage({ type: "SEDM_CHECK_FOR_UPDATES" });

  assert.equal(response.ok, true);
  assert.equal(response.updateStatus.status, "current");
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
