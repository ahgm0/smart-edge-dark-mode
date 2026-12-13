# Changelog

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
