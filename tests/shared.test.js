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
  assert.equal(shared.normalizeSettings({ mode: "always" }).mode, "always");
  assert.equal(shared.normalizeSettings({ mode: "invalid" }).mode, "auto");
});

test("parses color details once and detects dark colors by luminance", () => {
  const white = shared.getColorDetails("rgb(255, 255, 255)");
  assert.equal(white.luminance, 1);
  assert.equal(shared.isDarkColor("rgba(0, 0, 0, 0.9)"), true);
  assert.equal(shared.isDarkColor("rgba(0, 0, 0, 0)"), false);
  assert.equal(shared.getColorDetails("not-a-color"), null);
});

test("classifies dark, saturated, light, and overlay gradients", () => {
  const brandRed = shared.getGradientSummary("linear-gradient(rgb(171, 31, 36), rgb(145, 28, 36))");
  assert.equal(brandRed.isDark, true);
  assert.equal(brandRed.isSaturated, true);
  assert.equal(brandRed.isLight, false);

  const lightGrad = shared.getGradientSummary("linear-gradient(#fff, #eee)");
  assert.equal(lightGrad.isDark, false);
  assert.equal(lightGrad.isSaturated, false);
  assert.equal(lightGrad.isLight, true);
  assert.equal(lightGrad.isDarkOverlay, false);

  const darkScrim = shared.getGradientSummary(
    "linear-gradient(rgba(12, 12, 15, 0) 0%, rgba(12, 12, 15, 0.8) 75.83%)"
  );
  assert.equal(darkScrim.isDark, false);
  assert.equal(darkScrim.isDarkOverlay, true);

  const whiteScrim = shared.getGradientSummary(
    "linear-gradient(rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.8) 100%)"
  );
  assert.equal(whiteScrim.isDarkOverlay, false);

  const layeredScrim = shared.getGradientSummary(
    'linear-gradient(rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.5)), url("https://example.com/cover.jpg#fff")'
  );
  assert.equal(layeredScrim.isDarkOverlay, true);

  assert.equal(shared.getGradientSummary('url("photo.jpg")'), null);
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

test("ignores prototype keys in overrides and normalizes edge-case colors", () => {
  const input = JSON.parse('{"overrides":{"__proto__":{"enabled":true},"constructor":{"enabled":true},"prototype":{"enabled":true},"ok.com":{"enabled":false}}}');
  const normalized = shared.normalizeSettings(input);
  assert.deepEqual(Object.keys(normalized.overrides), ["ok.com"]);
  assert.equal(Object.prototype.hasOwnProperty.call(normalized.overrides, "constructor"), false);

  const clamped = shared.getColorDetails("rgba(300, 0, 128, 150%)");
  assert.deepEqual(Array.from(clamped.rgb), [255, 0, 128]);
  assert.equal(clamped.alpha, 1);
  assert.equal(Object.isFrozen(clamped), true);
  assert.equal(shared.getColorDetails("rgba(300, 0, 128, 150%)"), clamped);
  assert.equal(shared.getColorDetails("rgba(0, 0, 0, 0)"), null);

  const hexGrad = shared.getGradientSummary("linear-gradient(#0008, #111f)");
  assert.equal(hexGrad.isDarkOverlay, true);
  assert.equal(hexGrad.isDark, false);

  assert.throws(() => shared.getReleaseApiUrl("https://github.com/../repo"));
});
