const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const popupSource = fs.readFileSync(
  path.join(__dirname, "..", "popup.js"),
  "utf8"
);

function createPopupHarness() {
  const elements = new Map();
  const ids = [
    "hostname",
    "version",
    "languageToggle",
    "status",
    "mode",
    "autoOptions",
    "autoStrategy",
    "scheduleOptions",
    "scheduleStart",
    "scheduleEnd",
    "toggleSite",
    "forceSite",
    "resetSite",
    "runTests",
    "updateStatus",
    "updatePublishedAt",
    "updateCheckedAt",
    "checkUpdates",
    "updateLink",
    "message"
  ];
  for (const id of ids) {
    elements.set(id, {
      addEventListener() {},
      removeAttribute(name) {
        delete this[name];
      },
      classList: {
        add() {},
        remove() {},
        toggle() {}
      },
      textContent: "",
      value: "",
      hidden: false
    });
  }

  const context = {
    chrome: {
      runtime: {
        getManifest() {
          return {
            version: "1.4.7",
            homepage_url: "https://github.com/ahgm0/smart-edge-dark-mode"
          };
        }
      }
    },
    document: {
      getElementById(id) {
        return elements.get(id);
      }
    },
    SmartEdgeDarkMode: {
      isTrustedReleaseUrl() {
        return true;
      }
    },
    URL,
    window: {
      addEventListener() {},
      localizationReady: new Promise(() => {}),
      localize(key, args = []) {
        return `${key}: ${Array.isArray(args) ? args.join(", ") : args}`;
      }
    }
  };
  vm.runInNewContext(popupSource, context);

  return { elements, context };
}

test("formats the last update check date as day/month/year", () => {
  const { elements, context } = createPopupHarness();

  context.renderUpdateStatus({
    status: "current",
    checkedAt: "2026-12-14T13:45:09.000Z"
  });

  assert.match(elements.get("updateCheckedAt").textContent, /14\/12\/2026/);
  assert.doesNotMatch(elements.get("updateCheckedAt").textContent, /12\/14\/2026/);
});

test("formats the published release date as day/month/year", () => {
  const { elements, context } = createPopupHarness();

  context.renderUpdateStatus({
    status: "available",
    latestVersion: "1.4.7",
    releaseUrl: "https://github.com/ahgm0/smart-edge-dark-mode/releases/tag/v1.4.7",
    publishedAt: "2026-12-14T13:45:09.000Z"
  });

  assert.match(elements.get("updatePublishedAt").textContent, /14\/12\/2026/);
  assert.doesNotMatch(elements.get("updatePublishedAt").textContent, /12\/14\/2026/);
});
