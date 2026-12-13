# Changelog

## [1.3.0] - 2026-12-13

### Added

- Add a persistent Vietnamese/English language toggle with country-flag icons in the popup header.
- Center the popup brand block vertically against the version and language controls.
- Bump the extension version for the language selector.

## [1.2.0] - 2026-12-13

### Added

- Localize the extension popup and website test page in Vietnamese or English based on the Edge UI language, defaulting to English for other locales.
- Replace the unreliable NeverSSL light-site test with the HTTPS W3C homepage.
- Bump the extension version for localization and test-site updates.

## [1.1.2] - 2026-12-13

### Changed

- Reduce the popup width and constrain its height to the controls through the website test button, keeping lower settings available by scrolling.
- Bump the extension version for the popup layout update.

## [1.1.1] - 2026-12-13

### Added

- Add a dark browser-window icon with a luminous crescent for the extension toolbar and listing.
- Bump the extension version for the icon update.

## [1.1.0] - 2026-12-13

### Added

- Check GitHub Releases for stable updates on installation, browser startup, and every 24 hours; show the result and a release link in the popup.
- Add a manual update check and document the unpacked-extension reload process.
- Bump the extension version for the update-check feature.

## [1.0.3] - 2026-12-13

### Added

- Add complete English and Vietnamese GitHub documentation covering features, privacy, unpacked installation, testing, project structure, and repository metadata.
- Add GitHub publishing instructions in both languages.
- Bump the extension version for this documented project update.

## [1.0.2] - 2026-12-12

### Fixed

- Handle tabs that close between tab enumeration, settings delivery, and badge updates. Expected stale-tab/content-script errors are consumed; unexpected tab API errors are logged.

## [1.0.1] - 2026-12-12

### Fixed

- Avoid false native-dark detection from unrelated page classes or SEO slugs that merely contain `dark` or `night`. Theme detection now requires a standalone, theme-shaped class token; this fixes the BrowserStack guide page being skipped while its body is white.
- Preserve dark local surfaces and saturated color regions while darkening the rest of mixed-theme pages.

### Added

- Add a popup-launched live-site test runner with temporary per-tab settings and a catalog for light pages, native-dark-capable sites, and mixed-theme pages.
