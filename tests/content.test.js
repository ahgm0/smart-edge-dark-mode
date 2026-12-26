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
  let ownTextRects = [];
  let bounds = { width: 100, height: 100 };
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
    get childNodes() {
      const nodes = [...children];
      if (ownTextContent.trim()) {
        nodes.unshift({
          nodeType: 3,
          textContent: ownTextContent,
          parentElement: this,
          getTextRects: () => ownTextRects
        });
      }
      return nodes;
    },
    set textContent(value) {
      ownTextContent = value;
      ownTextRects = value.trim() ? [{ width: 24, height: 12 }] : [];
    },
    getOwnTextContent() {
      return ownTextContent;
    },
    getOwnTextRects() {
      return ownTextRects;
    },
    getTextRects() {
      return ownTextRects.concat(children.flatMap(child => child.getTextRects()));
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
      if (selector === "img" && this.tagName === "IMG") {
        return true;
      }
      if (selector.includes("footer") && this.tagName === "FOOTER") {
        return true;
      }
      if (this.isInteractive && this.tagName === "A") {
        return selector.includes("a[href]");
      }
      return this.isInteractive
        && (selector.includes("button") || selector.includes("[role=") || selector.includes("[tabindex]"));
    },
    closest() {
      let ancestor = this;
      while (ancestor) {
        if (ancestor.getAttribute("data-sedm-preserve") === "on"
          || ancestor.getAttribute("data-sedm-background") === "on") {
          return ancestor;
        }
        ancestor = ancestor.parentElement;
      }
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
    querySelectorAll(selector) {
      const matchingElements = [];
      function collectMatches(element) {
        element.getChildren().forEach(child => {
          if (child.matches(selector)) {
            matchingElements.push(child);
          }
          collectMatches(child);
        });
      }
      collectMatches(this);
      return matchingElements;
    },
    getBoundingClientRect() {
      return bounds;
    },
    setBounds(value) {
      bounds = value;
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
  const mutationObservers = [];
  let settingsCallback;
  let messageListener;
  let backgroundSettingsRequests = 0;
  let computedStyleCalls = 0;
  let lastReportedStatus = null;
  let sampledElement = null;
  let clock = 0;

  let querySelectorAllCalls = 0;
  let setIntervalCalls = 0;
  let clearIntervalCalls = 0;
  let mediaMatches = true;
  const document = {
    documentElement: root,
    body,
    addEventListener(name, callback) {
      documentListeners.set(name, callback);
    },
    elementsFromPoint() {
      return sampledElement ? [sampledElement] : [];
    },
    querySelectorAll() {
      querySelectorAllCalls += 1;
      return [];
    },
    createTreeWalker(scope, whatToShow) {
      if (whatToShow === 4) {
        const textNodes = [];
        function collectTextNodes(element) {
          if (element.getOwnTextContent().trim()) {
            textNodes.push({
              nodeType: 3,
              textContent: element.getOwnTextContent(),
              parentElement: element,
              getTextRects: () => element.getOwnTextRects()
            });
          }
          element.getChildren().forEach(collectTextNodes);
        }
        collectTextNodes(scope);
        let index = 0;
        return {
          nextNode() {
            return textNodes[index++] || null;
          }
        };
      }
      const children = [];
      function collectElements(element) {
        element.getChildren().forEach(child => {
          children.push(child);
          collectElements(child);
        });
      }
      collectElements(scope);
      let index = 0;
      const walker = {
        currentNode: scope,
        nextNode() {
          const next = children[index++] || null;
          if (next) {
            walker.currentNode = next;
          }
          return next;
        },
        nextSibling() {
          const current = walker.currentNode;
          if (!current || !current.parentElement || current === scope) {
            return null;
          }
          const siblings = current.parentElement.getChildren();
          const currentIdx = siblings.indexOf(current);
          if (currentIdx === -1 || currentIdx + 1 >= siblings.length) {
            return null;
          }
          const next = siblings[currentIdx + 1];
          walker.currentNode = next;
          index = children.indexOf(next) + 1;
          return next;
        },
        parentNode() {
          const current = walker.currentNode;
          if (!current || current === scope || !current.parentElement) {
            return null;
          }
          walker.currentNode = current.parentElement;
          return current.parentElement;
        }
      };
      return walker;
    },
    createRange() {
      let scope;
      return {
        selectNodeContents(element) {
          scope = element;
        },
        getClientRects() {
          return scope.getTextRects();
        }
      };
    }
  };
  const window = {
    innerWidth: 1024,
    innerHeight: 768,
    matchMedia() {
      return {
        get matches() {
          return mediaMatches;
        },
        addEventListener() {}
      };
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
      onMessage: {
        addListener(listener) {
          messageListener = listener;
        }
      },
      sendMessage(message, callback) {
        if (message.type === "SEDM_GET_SETTINGS") {
          backgroundSettingsRequests += 1;
          settingsCallback = callback;
        } else {
          if (message.type === "SEDM_REPORT_STATUS") {
            lastReportedStatus = message.status;
          }
          if (callback) {
            callback();
          }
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
    constructor(callback) {
      this.callback = callback;
      mutationObservers.push(this);
    }
    observe() {}
    disconnect() {}
  }
  const context = {
    NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4 },
    MutationObserver,
    URL,
    chrome,
    clearTimeout() {},
    document,
    getComputedStyle(element, pseudo) {
      if (pseudo === "::before" || pseudo === "::after") {
        const pseudoStyle = pseudo === "::before" ? element.beforeStyle : element.afterStyle;
        return pseudoStyle || {
          content: "none",
          backgroundColor: "rgba(0, 0, 0, 0)",
          backgroundImage: "none"
        };
      }
      computedStyleCalls += 1;
      return {
        colorScheme: element.colorScheme || "light",
        display: element.display || "block",
        visibility: "visible",
        opacity: "1",
        color: element.textColor || "rgb(0, 0, 0)",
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
      setIntervalCalls += 1;
      return setIntervalCalls;
    },
    clearInterval() {
      clearIntervalCalls += 1;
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
    clearIntervalCalls: () => clearIntervalCalls,
    computedStyleCalls: () => computedStyleCalls,
    documentListeners,
    idleCallbacks,
    lastReportedStatus: () => lastReportedStatus,
    mutationObservers,
    querySelectorAllCalls: () => querySelectorAllCalls,
    root,
    setIntervalCalls: () => setIntervalCalls,
    setMediaMatches(value) {
      mediaMatches = value;
    },
    setSampledElement(element) {
      sampledElement = element;
    },
    respondWithSettings(overrideSettings = null) {
      settingsCallback({
        ok: true,
        settings: overrideSettings || context.SmartEdgeDarkMode.DEFAULT_SETTINGS
      });
    },
    updateSettings(nextSettings) {
      const sendResponse = () => {};
      messageListener({ type: "SEDM_UPDATE_SETTINGS", settings: nextSettings }, {}, sendResponse);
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

test("ignores a dark theme marker when the effective page background is clearly light", () => {
  const harness = createHarness();
  harness.root.className = "dark";
  harness.body.backgroundColor = "rgb(238, 238, 238)";
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, false);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), "on");
});

test("keeps native dark detection when a dark marker has a dark background", () => {
  const harness = createHarness();
  harness.root.className = "dark";
  harness.body.backgroundColor = "rgb(30, 30, 30)";
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, true);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), null);
});

test("recognizes the boolean dark attribute used by YouTube", () => {
  const harness = createHarness();
  harness.root.setAttribute("dark", "");
  harness.body.backgroundColor = "rgb(15, 15, 15)";
  harness.body.textColor = "rgb(255, 255, 255)";
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, true);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), null);
});

test("does not treat a dark color-scheme declaration as dark when the background is clearly light", () => {
  const harness = createHarness();
  harness.body.colorScheme = "dark";
  harness.body.backgroundColor = "rgb(238, 238, 238)";
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, false);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), "on");
});

test("does not treat a color-scheme supporting both light and dark as native dark mode", () => {
  const harness = createHarness();
  harness.root.colorScheme = "light dark";
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, false);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), "on");
});

test("composites translucent page backgrounds before classifying them as clearly light", () => {
  const harness = createHarness();
  harness.root.backgroundColor = "rgb(0, 0, 0)";
  harness.body.backgroundColor = "rgba(255, 255, 255, 0.65)";
  harness.root.className = "dark";
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, true);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), null);
});

test("checks a wrapper background when the root and body backgrounds are transparent", () => {
  const harness = createHarness();
  const wrapper = createElement("main", harness.body);
  wrapper.backgroundColor = "rgb(238, 238, 238)";
  harness.body.append(wrapper);
  harness.setSampledElement(wrapper);
  harness.root.className = "dark";
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, false);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), "on");
});

test("preserves native dark detection for a dark wrapper background", () => {
  const harness = createHarness();
  const wrapper = createElement("main", harness.body);
  wrapper.backgroundColor = "rgb(30, 30, 30)";
  const heading = createElement("h1", wrapper);
  heading.textColor = "rgb(255, 255, 255)";
  heading.textContent = "Dark page content";
  wrapper.append(heading);
  harness.body.append(wrapper);
  harness.setSampledElement(wrapper);
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, true);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), null);
});

test("rechecks native dark mode when temporary settings arrive after page load", () => {
  const harness = createHarness();
  harness.body.backgroundColor = "rgb(30, 30, 30)";
  harness.body.textColor = "rgb(255, 255, 255)";
  harness.body.textContent = "Initial dark shell";
  harness.setSampledElement(harness.body);
  harness.respondWithSettings();
  assert.equal(harness.lastReportedStatus().nativeDark, true);

  harness.body.backgroundColor = "rgb(255, 255, 255)";
  harness.body.textColor = "rgb(0, 0, 0)";
  harness.updateSettings({
    mode: "manual",
    autoStrategy: "system",
    scheduleStart: "18:00",
    scheduleEnd: "06:00",
    overrides: { "example.com": { enabled: true } }
  });

  assert.equal(harness.lastReportedStatus().nativeDark, false);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), "on");
});

test("does not infer native dark mode from a dark visual surface without page content", () => {
  const harness = createHarness();
  const visualSurface = createElement("div", harness.body);
  visualSurface.backgroundColor = "rgb(20, 20, 20)";
  harness.body.append(visualSurface);
  harness.setSampledElement(visualSurface);
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, false);
  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), "on");
});

test("does not infer native dark mode from dark background with dark page text", () => {
  const harness = createHarness();
  harness.body.textContent = "Light page text";
  harness.body.backgroundColor = "rgb(20, 20, 20)";
  harness.body.textColor = "rgb(0, 0, 0)";
  harness.setSampledElement(harness.body);
  harness.respondWithSettings();

  assert.equal(harness.lastReportedStatus().nativeDark, false);
});

test("does not preserve gradient regions containing text or controls", () => {
  const harness = createHarness();
  const textRegion = createElement("div", harness.body);
  textRegion.backgroundImage = "linear-gradient(#fff, #eee)";
  const textLabel = createElement("span", textRegion);
  textLabel.textContent = "Map tools";
  textRegion.append(textLabel);
  const controlRegion = createElement("div", harness.body);
  controlRegion.backgroundImage = "linear-gradient(#fff, #eee)";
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

test("preserves background images with screen-reader-only text", () => {
  const harness = createHarness();
  const avatar = createElement("span", harness.body);
  avatar.backgroundImage = 'url("avatar.png")';
  const accessibleName = createElement("span", avatar);
  accessibleName.textContent = "Hoàng Việt Anh";
  accessibleName.setBounds({ width: 1, height: 1 });
  avatar.append(accessibleName);
  harness.body.append(avatar);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(avatar.getAttribute("data-sedm-background"), "on");
});

test("preserves URL-backed images even when the element includes visible text", () => {
  const harness = createHarness();
  const avatar = createElement("span", harness.body);
  avatar.backgroundImage = 'url("avatar.png")';
  const label = createElement("span", avatar);
  label.textContent = "Profile photo";
  avatar.append(label);
  harness.body.append(avatar);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(avatar.getAttribute("data-sedm-background"), "on");
});

test("does not preserve large URL-backed regions when they contain visible text", () => {
  const harness = createHarness();
  const imageRegion = createElement("section", harness.body);
  imageRegion.backgroundImage = 'url("hero-background.jpg")';
  imageRegion.setBounds({ width: 1200, height: 600 });
  const label = createElement("span", imageRegion);
  label.textContent = "Welcome";
  imageRegion.append(label);
  harness.body.append(imageRegion);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(imageRegion.getAttribute("data-sedm-background"), null);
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

test("preserves dark panels with light text and interactive descendants", () => {
  const harness = createHarness();
  const darkPanel = createElement("section", harness.body);
  darkPanel.backgroundColor = "rgb(20, 20, 20)";
  const label = createElement("span", darkPanel);
  label.textColor = "rgb(255, 255, 255)";
  label.textContent = "Footer";
  const control = createElement("button", darkPanel);
  control.isInteractive = true;
  darkPanel.append(label);
  darkPanel.append(control);
  harness.body.append(darkPanel);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(darkPanel.getAttribute("data-sedm-preserve"), "on");
});

test("does not preserve viewport-sized app shells around many controls", () => {
  const harness = createHarness();
  const appShell = createElement("div", harness.body);
  appShell.backgroundColor = "rgb(0, 123, 139)";
  appShell.setBounds({ width: 900, height: 700 });
  for (let index = 0; index < 8; index += 1) {
    const control = createElement("button", appShell);
    control.isInteractive = true;
    control.textColor = "rgb(255, 255, 255)";
    control.textContent = `Tool ${index}`;
    appShell.append(control);
  }
  harness.body.append(appShell);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(appShell.getAttribute("data-sedm-preserve"), null);
});

test("rechecks a protected ancestor when new interactive content is added", () => {
  const harness = createHarness();
  const darkPanel = createElement("section", harness.body);
  darkPanel.backgroundColor = "rgb(20, 20, 20)";
  harness.body.append(darkPanel);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }
  assert.equal(darkPanel.getAttribute("data-sedm-preserve"), "on");

  const control = createElement("button", darkPanel);
  control.isInteractive = true;
  darkPanel.append(control);
  harness.mutationObservers[0].callback([{
    type: "childList",
    target: darkPanel,
    addedNodes: [control]
  }]);

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(darkPanel.getAttribute("data-sedm-preserve"), null);
});

test("rechecks a protected ancestor when content is added during its active scan", () => {
  const harness = createHarness();
  const imageRegion = createElement("section", harness.body);
  imageRegion.backgroundImage = 'url("hero-background.jpg")';
  imageRegion.setBounds({ width: 1200, height: 600 });
  harness.body.append(imageRegion);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }
  assert.equal(imageRegion.getAttribute("data-sedm-background"), "on");

  const placeholder = createElement("span", imageRegion);
  imageRegion.append(placeholder);
  harness.mutationObservers[0].callback([{
    type: "childList",
    target: imageRegion,
    addedNodes: [placeholder]
  }]);

  let timeRemainingCalls = 0;
  harness.idleCallbacks.shift()({
    didTimeout: false,
    timeRemaining: () => (timeRemainingCalls++ === 0 ? 10 : 0)
  });

  const loadedLabel = createElement("span", imageRegion);
  loadedLabel.textContent = "Loaded label";
  imageRegion.append(loadedLabel);
  harness.mutationObservers[0].callback([{
    type: "childList",
    target: imageRegion,
    addedNodes: [loadedLabel]
  }]);

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(imageRegion.getAttribute("data-sedm-background"), null);
});

test("preserves light text over a light ancestor background", () => {
  const harness = createHarness();
  const lightSection = createElement("section", harness.body);
  lightSection.backgroundColor = "rgb(255, 255, 255)";
  const footerText = createElement("p", lightSection);
  footerText.textColor = "rgb(255, 255, 255)";
  footerText.textContent = "Footer text";
  lightSection.append(footerText);
  harness.body.append(lightSection);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(footerText.getAttribute("data-sedm-text-contrast"), "on");
  assert.equal(footerText.getAttribute("data-sedm-preserve"), null);
});

test("does not preserve light text over a dark ancestor background", () => {
  const harness = createHarness();
  const darkSection = createElement("section", harness.body);
  darkSection.backgroundColor = "rgb(20, 20, 20)";
  const text = createElement("p", darkSection);
  text.textColor = "rgb(255, 255, 255)";
  text.textContent = "Already readable";
  darkSection.append(text);
  harness.body.append(darkSection);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(text.getAttribute("data-sedm-text-contrast"), null);
});

test("does not preserve light text together with its own light background", () => {
  const harness = createHarness();
  const textBox = createElement("p", harness.body);
  textBox.backgroundColor = "rgb(255, 255, 255)";
  textBox.textColor = "rgb(255, 255, 255)";
  textBox.textContent = "Text and background are the same color";
  harness.body.append(textBox);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(textBox.getAttribute("data-sedm-text-contrast"), null);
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

test("preserves background-image cards with dark pseudo overlays and white text", () => {
  const harness = createHarness();
  const card = createElement("div", harness.body);
  card.backgroundImage = 'url("faculty-card.jpg")';
  card.setBounds({ width: 438, height: 460 });
  card.beforeStyle = {
    content: '""',
    backgroundColor: "rgba(0, 0, 0, 0)",
    backgroundImage: "linear-gradient(rgba(0, 0, 0, 0.6) 0%, rgba(0, 0, 0, 0) 100%)"
  };
  const title = createElement("h5", card);
  title.textColor = "rgb(255, 255, 255)";
  title.textContent = "Khoa Công nghệ thông tin";
  const link = createElement("a", card);
  link.isInteractive = true;
  card.append(title);
  card.append(link);
  harness.body.append(card);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(card.getAttribute("data-sedm-background"), "on");
  assert.equal(title.getAttribute("data-sedm-text-contrast"), null);
});

test("preserves large background-image banners with dark pseudo overlays", () => {
  const harness = createHarness();
  const banner = createElement("section", harness.body);
  banner.backgroundImage = 'url("hero-banner.jpg")';
  banner.setBounds({ width: 1200, height: 510 });
  banner.beforeStyle = {
    content: '""',
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    backgroundImage: "none"
  };
  const heading = createElement("h2", banner);
  heading.textColor = "rgb(255, 255, 255)";
  heading.textContent = "Digital mindset";
  banner.append(heading);
  harness.body.append(banner);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(banner.getAttribute("data-sedm-background"), "on");
  assert.equal(heading.getAttribute("data-sedm-text-contrast"), null);
});

test("preserves image containers with dark gradient pseudo overlays", () => {
  const harness = createHarness();
  const thumb = createElement("a", harness.body);
  thumb.setBounds({ width: 827, height: 460 });
  thumb.beforeStyle = {
    content: '""',
    backgroundColor: "rgba(0, 0, 0, 0)",
    backgroundImage: "linear-gradient(rgba(12, 12, 15, 0) 0%, rgba(12, 12, 15, 0.8) 75.83%)"
  };
  const img = createElement("img", thumb);
  img.setBounds({ width: 827, height: 460 });
  thumb.append(img);
  harness.body.append(thumb);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(thumb.getAttribute("data-sedm-preserve"), "on");
});

test("preserves dark saturated brand gradients and stops light-ancestor text contrast walk", () => {
  const harness = createHarness();
  harness.body.backgroundColor = "rgb(255, 255, 255)";

  const footer = createElement("footer", harness.body);
  footer.backgroundImage = "linear-gradient(rgb(171, 31, 36), rgb(145, 28, 36))";
  footer.setBounds({ width: 935, height: 1400 });
  const footerLink = createElement("a", footer);
  footerLink.isInteractive = true;
  footerLink.textColor = "rgb(255, 255, 255)";
  footerLink.textContent = "Phòng Đào tạo";
  footer.append(footerLink);

  const card = createElement("div", harness.body);
  card.backgroundImage = "linear-gradient(to right bottom, rgb(171, 31, 36), rgb(145, 28, 36))";
  card.setBounds({ width: 438, height: 273 });
  const heading = createElement("h3", card);
  heading.textColor = "rgb(255, 255, 255)";
  heading.textContent = "XANH - CÔNG NGHỆ - HIỆN ĐẠI";
  card.append(heading);

  const editorialSection = createElement("section", harness.body);
  editorialSection.backgroundImage = "linear-gradient(rgb(141, 18, 22), rgb(171, 31, 36))";
  editorialSection.setBounds({ width: 935, height: 1900 });
  for (let index = 0; index < 15; index += 1) {
    const link = createElement("a", editorialSection);
    link.isInteractive = true;
    link.textColor = "rgb(255, 255, 255)";
    link.textContent = `Program ${index}`;
    editorialSection.append(link);
  }
  const unpreservedLabel = createElement("p", editorialSection);
  unpreservedLabel.textColor = "rgb(255, 255, 255)";
  unpreservedLabel.textContent = "Inside brand gradient";
  editorialSection.append(unpreservedLabel);

  const appShellSection = createElement("div", harness.body);
  appShellSection.backgroundImage = "linear-gradient(rgb(171, 31, 36), rgb(145, 28, 36))";
  appShellSection.setBounds({ width: 935, height: 900 });
  for (let index = 0; index < 8; index += 1) {
    const control = createElement("button", appShellSection);
    control.isInteractive = true;
    control.textColor = "rgb(255, 255, 255)";
    control.textContent = `Tool ${index}`;
    appShellSection.append(control);
  }
  const shellLabel = createElement("p", appShellSection);
  shellLabel.textColor = "rgb(255, 255, 255)";
  shellLabel.textContent = "Inside app shell gradient";
  appShellSection.append(shellLabel);

  harness.body.append(footer);
  harness.body.append(card);
  harness.body.append(editorialSection);
  harness.body.append(appShellSection);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(footer.getAttribute("data-sedm-preserve"), "on");
  assert.equal(footerLink.getAttribute("data-sedm-text-contrast"), null);
  assert.equal(card.getAttribute("data-sedm-preserve"), "on");
  assert.equal(heading.getAttribute("data-sedm-text-contrast"), null);
  assert.equal(editorialSection.getAttribute("data-sedm-preserve"), "on");
  assert.equal(unpreservedLabel.getAttribute("data-sedm-text-contrast"), null);
  assert.equal(appShellSection.getAttribute("data-sedm-preserve"), null);
  assert.equal(shellLabel.getAttribute("data-sedm-text-contrast"), null);
});

test("preserves background-image banners layered with an inline dark scrim gradient", () => {
  const harness = createHarness();
  const banner = createElement("section", harness.body);
  banner.backgroundImage = 'linear-gradient(rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.5)), url("cover.jpg")';
  banner.setBounds({ width: 935, height: 94 });
  const heading = createElement("h2", banner);
  heading.textColor = "rgb(255, 255, 255)";
  heading.textContent = "Featured today";
  banner.append(heading);
  harness.body.append(banner);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(banner.getAttribute("data-sedm-background"), "on");
  assert.equal(heading.getAttribute("data-sedm-text-contrast"), null);
});

test("preserves translucent dark overlay badges with light foreground text", () => {
  const harness = createHarness();
  const badge = createElement("div", harness.body);
  badge.backgroundColor = "rgba(0, 0, 0, 0.59)";
  badge.textColor = "rgb(255, 255, 255)";
  badge.textContent = "Collection";
  badge.setBounds({ width: 96, height: 24 });

  const iconWrapper = createElement("div", harness.body);
  iconWrapper.backgroundColor = "rgba(0, 0, 0, 0.51)";
  iconWrapper.setBounds({ width: 42, height: 42 });
  const icon = createElement("span", iconWrapper);
  icon.textColor = "rgb(255, 255, 255)";
  icon.textContent = "more_horiz";
  iconWrapper.append(icon);

  harness.body.append(badge);
  harness.body.append(iconWrapper);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(badge.getAttribute("data-sedm-preserve"), "on");
  assert.equal(iconWrapper.getAttribute("data-sedm-preserve"), "on");
  assert.equal(icon.getAttribute("data-sedm-text-contrast"), null);
});

test("skips subtrees of protected regions, SVG elements, and display:none nodes", () => {
  const harness = createHarness();
  const darkFooter = createElement("footer", harness.body);
  darkFooter.backgroundColor = "rgb(15, 15, 15)";
  const footerChild = createElement("div", darkFooter);
  const footerLink = createElement("a", footerChild);
  footerChild.append(footerLink);
  darkFooter.append(footerChild);

  const svg = createElement("svg", harness.body);
  const pathNode = createElement("path", svg);
  svg.append(pathNode);

  const hidden = createElement("div", harness.body);
  hidden.display = "none";
  const hiddenChild = createElement("span", hidden);
  hidden.append(hiddenChild);

  const trailing = createElement("div", harness.body);
  trailing.backgroundColor = "rgb(20, 20, 20)";
  harness.body.append(darkFooter);
  harness.body.append(svg);
  harness.body.append(hidden);
  harness.body.append(trailing);
  harness.respondWithSettings();

  const callsBefore = harness.computedStyleCalls();
  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }
  const callsAfter = harness.computedStyleCalls() - callsBefore;

  assert.equal(darkFooter.getAttribute("data-sedm-preserve"), "on");
  assert.equal(trailing.getAttribute("data-sedm-preserve"), "on");
  // Should visit body, darkFooter, hidden, trailing (plus 1 shell recheck on darkFooter)
  // without calling getComputedStyle on footerChild, footerLink, pathNode, or hiddenChild.
  assert.ok(callsAfter <= 6, `Expected <= 6 style calls, got ${callsAfter}`);
});

test("does not force contrast on light text that has its own opaque light background inside a light parent", () => {
  const harness = createHarness();
  const parent = createElement("section", harness.body);
  parent.backgroundColor = "rgb(255, 255, 255)";
  const selfLight = createElement("p", parent);
  selfLight.backgroundColor = "rgb(255, 255, 255)";
  selfLight.textColor = "rgb(255, 255, 255)";
  selfLight.textContent = "Hidden white on white";
  parent.append(selfLight);
  harness.body.append(parent);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }

  assert.equal(selfLight.getAttribute("data-sedm-text-contrast"), null);
});

test("skips native-dark detection and DOM count queries when disabled", () => {
  const harness = createHarness();
  harness.body.backgroundColor = "rgb(255, 255, 255)";
  harness.respondWithSettings({
    mode: "manual",
    autoStrategy: "system",
    scheduleStart: "18:00",
    scheduleEnd: "06:00",
    overrides: {}
  });

  assert.equal(harness.root.getAttribute("data-smart-edge-dark-mode"), null);
  assert.equal(harness.computedStyleCalls(), 0);
  assert.equal(harness.querySelectorAllCalls(), 0);
});

test("does not reset the schedule interval on repeated applySettings calls", () => {
  const harness = createHarness();
  harness.body.backgroundColor = "rgb(255, 255, 255)";
  harness.respondWithSettings({
    mode: "auto",
    autoStrategy: "schedule",
    scheduleStart: "00:00",
    scheduleEnd: "00:00",
    overrides: {}
  });

  assert.equal(harness.setIntervalCalls(), 1);
  assert.equal(harness.clearIntervalCalls(), 0);

  harness.windowListeners.get("pageshow")({ persisted: false });
  assert.equal(harness.setIntervalCalls(), 1);
  assert.equal(harness.clearIntervalCalls(), 0);
});

test("skips attribute mutations inside an already-protected region", () => {
  const harness = createHarness();
  const darkPanel = createElement("section", harness.body);
  darkPanel.backgroundColor = "rgb(20, 20, 20)";
  const child = createElement("span", darkPanel);
  darkPanel.append(child);
  harness.body.append(darkPanel);
  harness.respondWithSettings();

  while (harness.idleCallbacks.length > 0) {
    harness.idleCallbacks.shift()({ didTimeout: true, timeRemaining: () => 10 });
  }
  assert.equal(darkPanel.getAttribute("data-sedm-preserve"), "on");

  harness.mutationObservers[0].callback([{
    type: "attributes",
    attributeName: "class",
    target: child
  }]);
  assert.equal(harness.idleCallbacks.length, 0);
});
