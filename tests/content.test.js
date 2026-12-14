const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const contentSource = fs.readFileSync(
  path.join(__dirname, "..", "content.js"),
  "utf8"
);
const sharedSource = fs.readFileSync(
  path.join(__dirname, "..", "shared.js"),
  "utf8"
);

function createElement(name, parentElement = null) {
  const attributes = new Map();
  const children = [];
  let ownTextContent = "";
  return {
    nodeType: 1,
    tagName: name.toUpperCase(),
    className: "",
    isInteractive: false,
    parentElement,
    isConnected: true,
    get textContent() {
      return ownTextContent + children.map(child => child.textContent).join("");
    },
    set textContent(value) {
      ownTextContent = value;
    },
    append(child) {
      children.push(child);
    },
    getAttribute(attribute) {
      return attributes.get(attribute) || null;
    },
    hasAttribute(attribute) {
      return attributes.has(attribute);
    },
    setAttribute(attribute, value) {
      attributes.set(attribute, value);
    },
    removeAttribute(attribute) {
      attributes.delete(attribute);
    },
    matches(selector) {
      return this.isInteractive
        && (selector.includes("button") || selector.includes("[role=") || selector.includes("[tabindex]"));
    },
    closest() {
      return null;
    },
    querySelector(selector) {
      for (const child of children) {
        if (child.matches(selector)) {
          return child;
        }
        const descendant = child.querySelector(selector);
        if (descendant) {
          return descendant;
        }
      }
      return null;
    },
    querySelectorAll() {
      return [];
    },
    getBoundingClientRect() {
      return { width: 100, height: 100 };
    },
    getChildren() {
      return children;
    }
  };
}

function createHarness(cachedSettings = null) {
  const root = createElement("html");
  const body = createElement("body", root);
  const documentListeners = new Map();
  const windowListeners = new Map();
  const idleCallbacks = [];
  let settingsCallback;
  let backgroundSettingsRequests = 0;
  let computedStyleCalls = 0;
  let clock = 0;

  const document = {
    documentElement: root,
    body,
    addEventListener(name, callback) {
      documentListeners.set(name, callback);
    },
    querySelectorAll() {
      return [];
    },
    createTreeWalker(scope) {
      const children = scope.getChildren();
      let index = 0;
      return {
        nextNode() {
          return children[index++] || null;
        }
      };
    }
  };
  const window = {
    matchMedia() {
      return { matches: true, addEventListener() {} };
    },
    requestIdleCallback(callback) {
      idleCallbacks.push(callback);
      return idleCallbacks.length;
    },
    cancelIdleCallback() {},
    addEventListener(name, callback) {
      windowListeners.set(name, callback);
    },
    performance: {
      now() {
        clock += 1;
        return clock;
      }
    }
  };
  const chrome = {
    runtime: {
      lastError: null,
      onMessage: { addListener() {} },
      sendMessage(message, callback) {
        if (message.type === "SEDM_GET_SETTINGS") {
          backgroundSettingsRequests += 1;
          settingsCallback = callback;
        } else if (callback) {
          callback();
        }
      },
    },
    storage: {
      local: {
        get(key, callback) {
          callback(cachedSettings ? { [key]: cachedSettings } : {});
        }
      }
    }
  };
  class MutationObserver {
    observe() {}
    disconnect() {}
  }
  const context = {
    NodeFilter: { SHOW_ELEMENT: 1 },
    MutationObserver,
    URL,
    chrome,
    clearInterval() {},
    clearTimeout() {},
    document,
    getComputedStyle(element) {
      computedStyleCalls += 1;
      return {
        colorScheme: "light",
        backgroundColor: element.backgroundColor || "rgba(0, 0, 0, 0)",
        backgroundImage: element.backgroundImage || "none",
        position: "static",
        borderTopWidth: "0px",
        borderRightWidth: "0px",
        borderBottomWidth: "0px",
        borderLeftWidth: "0px",
        borderTopColor: "rgba(0, 0, 0, 0)",
        borderRightColor: "rgba(0, 0, 0, 0)",
        borderBottomColor: "rgba(0, 0, 0, 0)",
        borderLeftColor: "rgba(0, 0, 0, 0)"
      };
    },
    location: { hostname: "example.com" },
    performance: window.performance,
    setInterval() {
      return 1;
    },
    setTimeout() {
      return 1;
    },
    window
  };

  vm.runInNewContext(sharedSource, context);
  vm.runInNewContext(contentSource, context);

  return {
    body,
    backgroundSettingsRequests: () => backgroundSettingsRequests,
    computedStyleCalls: () => computedStyleCalls,
    documentListeners,
    idleCallbacks,
    root,
    respondWithSettings() {
      settingsCallback({ ok: true, settings: context.SmartEdgeDarkMode.DEFAULT_SETTINGS });
    },
    windowListeners
  };
}

test("activates dark mode before the initial visual scan finishes", () => {
  const harness = createHarness();
  harness.respondWithSettings();

  assert.equal(harness.backgroundSettingsRequests(), 1);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), "on");
  assert.equal(harness.idleCallbacks.length, 1);
});

test("uses cached settings without requesting them from the service worker", () => {
  const harness = createHarness({
    mode: "auto",
    autoStrategy: "system",
    scheduleStart: "18:00",
    scheduleEnd: "06:00",
    overrides: {}
  });

  assert.equal(harness.backgroundSettingsRequests(), 0);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), "on");
  assert.equal(harness.idleCallbacks.length, 1);
});

test("does not preserve background-image regions containing text or controls", () => {
  const harness = createHarness();
  const textRegion = createElement("div", harness.body);
  textRegion.backgroundImage = 'url("toolbar-texture.png")';
  const textLabel = createElement("span", textRegion);
  textLabel.textContent = "Map tools";
  textRegion.append(textLabel);
  const controlRegion = createElement("div", harness.body);
  controlRegion.backgroundImage = 'url("toolbar-texture.png")';
  const control = createElement("button", controlRegion);
  control.isInteractive = true;
  controlRegion.append(control);
  harness.body.append(textRegion);
  harness.body.append(controlRegion);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(textRegion.getAttribute("data-sedm-background"), null);
  assert.equal(controlRegion.getAttribute("data-sedm-background"), null);
});

test("preserves background-image regions without text or controls", () => {
  const harness = createHarness();
  const imageRegion = createElement("div", harness.body);
  imageRegion.backgroundImage = 'url("decorative-texture.png")';
  harness.body.append(imageRegion);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(imageRegion.getAttribute("data-sedm-background"), "on");
});

test("does not preserve colored regions containing text or controls", () => {
  const harness = createHarness();
  const textRegion = createElement("div", harness.body);
  textRegion.backgroundColor = "rgb(200, 30, 30)";
  const label = createElement("span", textRegion);
  label.textContent = "Toolbar";
  textRegion.append(label);
  const controlRegion = createElement("div", harness.body);
  controlRegion.backgroundColor = "rgb(20, 20, 20)";
  const control = createElement("button", controlRegion);
  control.isInteractive = true;
  controlRegion.append(control);
  harness.body.append(textRegion);
  harness.body.append(controlRegion);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(textRegion.getAttribute("data-sedm-preserve"), null);
  assert.equal(controlRegion.getAttribute("data-sedm-preserve"), null);
});

test("limits timeout scan work and rescans only when restored from back-forward cache", () => {
  const harness = createHarness();
  for (let index = 0; index < 20; index += 1) {
    harness.body.append(createElement("div", harness.body));
  }
  harness.respondWithSettings();

  const styleCallsBeforeScan = harness.computedStyleCalls();
  const firstScan = harness.idleCallbacks.shift();
  firstScan({ didTimeout: true, timeRemaining: () => 10 });
  const callsDuringFirstBatch = harness.computedStyleCalls() - styleCallsBeforeScan;

  assert.ok(callsDuringFirstBatch > 0);
  assert.ok(callsDuringFirstBatch <= 4);
  assert.ok(harness.idleCallbacks.length > 0);

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }
  harness.windowListeners.get("pageshow")({ persisted: false });
  assert.equal(harness.idleCallbacks.length, 0);

  harness.windowListeners.get("pageshow")({ persisted: true });
  assert.equal(harness.idleCallbacks.length, 1);
});
