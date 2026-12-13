const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sharedSource = fs.readFileSync(
  path.join(__dirname, "..", "shared.js"),
  "utf8"
);
const context = { URL };
vm.runInNewContext(sharedSource, context);
const shared = context.SmartEdgeDarkMode;
const homepageUrl = "https://github.com/ahgm0/smart-edge-dark-mode";

test("validates schedule times and normalizes settings and overrides", () => {
  assert.equal(shared.isValidTime("23:59"), true);
  assert.equal(shared.isValidTime("24:00"), false);
  assert.deepEqual(
    JSON.parse(JSON.stringify(shared.normalizeSettings({
      mode: "manual",
      autoStrategy: "schedule",
      scheduleStart: "bad",
      scheduleEnd: "06:30",
      overrides: {
        "example.com": { enabled: true, forceDark: "yes", ignored: true },
        invalid: null
      }
    }))),
    {
      mode: "manual",
      autoStrategy: "schedule",
      scheduleStart: "18:00",
      scheduleEnd: "06:30",
      overrides: { "example.com": { enabled: true } }
    }
  );
});

test("parses color details once and detects dark colors by luminance", () => {
  const white = shared.getColorDetails("rgb(255, 255, 255)");
  assert.equal(white.luminance, 1);
  assert.equal(shared.isDarkColor("rgba(0, 0, 0, 0.9)"), true);
  assert.equal(shared.isDarkColor("rgba(0, 0, 0, 0)"), false);
  assert.equal(shared.getColorDetails("not-a-color"), null);
});

test("trusts only release-tag URLs for the configured GitHub repository", () => {
  assert.equal(
    shared.getReleaseApiUrl(homepageUrl),
    "https://api.github.com/repos/ahgm0/smart-edge-dark-mode/releases/latest"
  );
  assert.equal(
    shared.isTrustedReleaseUrl(
      "https://github.com/ahgm0/smart-edge-dark-mode/releases/tag/v1.4.0",
      homepageUrl
    ),
    true
  );
  assert.equal(
    shared.isTrustedReleaseUrl(
      "https://github.com/another/project/releases/tag/v1.4.0",
      homepageUrl
    ),
    false
  );
  assert.equal(
    shared.isTrustedReleaseUrl(
      "https://github.com/ahgm0/smart-edge-dark-mode/releases/tag/v1.4.0?next=evil",
      homepageUrl
    ),
    false
  );
  assert.equal(
    shared.isTrustedReleaseUrl(
      "https://github.com/new-owner/renamed-repo/releases/tag/v2.0.0",
      "https://github.com/new-owner/renamed-repo"
    ),
    true
  );
});
