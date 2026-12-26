# Changelog

## [1.4.20] - 2026-12-26



## [1.4.19] - 2026-12-26

### Added

- Add a new "Always On" mode that forces dark mode on all websites, regardless of their native theme or content.

### Changed

- Support better for Edge on Mobile by adjusting the popup layout and ensuring all controls are accessible on smaller screens.
- Change a little other setting.

## [1.4.18] - 2026-12-24

### Added

- Integrate every website from the workspace `test_web_list` into the extension's live-site runner, retaining existing regression sites and avoiding duplicate GitHub, DNTU, and Toolesh entries.
- Add localized names and adaptive native-dark/applied-mode checks for the expanded website catalog.
- Apply temporary test settings to the final hostname after website redirects.

## [1.4.17] - 2026-12-24

### Fixed

- Preserve background-image banners that use an inline dark gradient scrim, so light foreground content is not double-inverted.
- Preserve translucent dark badges and icon wrappers when they contain light foreground content.

### Added

- Add regression coverage for layered image scrims and translucent dark overlays.

## [1.4.16] - 2026-12-24

### Fixed

- Preserve dark semantic page shells such as headers, navigation, footers, and banners during mixed-theme processing, so their light foreground content is not left on a brightened background.
- Keep native-dark detection working for sampled dark wrappers that contain visible page content, without relying on a `dark` class marker.
- Preserve dark and saturated gradient surfaces, recognize dark pseudo-element scrims over images, and retain light text on protected image cards.

### Added

- Add auto popup changelog display when a new extension version is installed or updated.
- Add a regression case for native-dark detection on a sampled dark wrapper containing a heading.
- Add DNTU to the live-site checks and cover gradient classification, image overlays, and brand-colored surfaces with regression tests.

## [1.4.15] - 2026-12-23

### Added

- Add a link to the extension's GitHub page in the popup.


### Changed

- Center the popup content horizontally.
- Support better for Edge on Mobile.
- Make header always on top, and blur the background behind it when the popup is scrolled.

## [1.4.14] - 2026-12-19

### Fixed

- Avoid treating dark-theme markers or `color-scheme` declarations as native dark mode when the effective page or sampled wrapper background is clearly light.
- Do not treat a `color-scheme` declaration supporting both light and dark as a dark-only theme.
- Preserve native-dark detection for dark backgrounds and keep detection dirty until the body is available.
- Bump the extension version for native-theme false-positive handling.

### Added

- Add regression tests for false-positive markers, light `color-scheme` surfaces, and transparent root/body wrapper backgrounds.

## [1.4.12] - 2026-12-16

### Changed

- Remove an unused `scripting` permission and correct the documented permission list.
- Clean up the popup logo markup and remove text-only styles from its image.
- Bump the extension version for this maintenance cleanup.

## [1.4.11] - 2026-12-16

### Fixed

- Avoid preserving a viewport-sized interactive app shell as one dark region, allowing its toolbar controls to darken independently.
- Bump the extension version for large interactive-region handling.

### Added

- Add a regression test for large interactive shells while retaining protection for compact dark panels.

## [1.4.10] - 2026-12-14

### Fixed

- Queue a follow-up visual scan when content changes inside a region already being scanned.
- Bump the extension version for reliable dynamic visual-protection updates.

### Added

- Add a regression test for content added after an active scan has advanced.

## [1.4.9] - 2026-12-14

### Fixed

- Recheck previously protected regions when asynchronous content is added, so late-loaded controls receive dark-mode processing.
- Bump the extension version for dynamic visual-protection updates.

### Added

- Add a regression test for interactive content added to an already-protected region.

## [1.4.8] - 2026-12-14

### Fixed

- Keep dark panels with light foreground content intact while allowing large mixed-content background images to darken with the page.
- Bump the extension version for mixed visual-region handling.

### Added

- Add regression tests for dark panels with controls and large background-image sections with text.

## [1.4.7] - 2026-12-14

### Fixed

- Keep light-colored text readable when its transparent text container sits on a light ancestor background.
- Bump the extension version for footer text contrast handling.

### Added

- Add regression tests for light text over light and dark ancestor backgrounds.

## [1.4.6] - 2026-12-14

### Fixed

- Keep URL-backed background images intact even when their element contains text or interactive descendants.
- Format update timestamps and release dates as day/month/year in the popup.
- For gradients and solid colors, detect visually hidden text from its containing element bounds before deciding whether to preserve the region.

### Added

- Add regression tests for URL-backed images, screen-reader-only labels, mixed-content gradients, and popup date formatting.

## [1.4.5] - 2026-12-14

### Fixed

- Avoid preserving an entire colored or background-image region when it contains text or interactive controls, allowing general site toolbars and menus to darken.
- Bump the extension version for mixed-content background handling.

### Added

- Add regression tests for mixed-content controls and decorative background preservation.

## [1.4.4] - 2026-12-14

### Fixed

- Correct the Microsoft Edge Add-ons API base path so the stable-release workflow can reach the product endpoints.
- Bump the extension version for the publishing workflow fix.

## [1.4.3] - 2026-12-14

### Changed

- Changed README
- Changed Main Icon in Pop-up window

## [1.4.2] - 2026-12-13

### Fixed

- Read a local settings snapshot before falling back to the service worker, reducing the asynchronous work before dark mode can activate.
- Keep the startup snapshot current after settings saves and sync-storage changes.
- Bump the extension version for faster settings initialization.

### Added

- Add regression tests for cached settings startup, service-worker fallback, and snapshot refresh.

## [1.4.1] - 2026-12-13

### Fixed

- Activate the dark filter as soon as settings are available instead of waiting for the full visual-protection scan.
- Limit each visual scan callback to a short time budget and avoid repeating the initial full scan on `pageshow`.
- Bump the extension version for startup flicker and scan-budget improvements.

### Added

- Add regression tests for early dark-mode activation, scan time budgeting, and back-forward-cache rescans.

## [1.4.0] - 2026-12-13

### Fixed

- Protect stylesheet-defined background images and prevent nested media wrappers from receiving repeated inverse filters.
- Replace repeated full-page visual scans with idle-time batches and targeted rescans for relevant DOM changes; remove fixed startup timers.
- Update only active tabs after settings changes and refresh inactive tabs when they become active.
- Share settings, color, and trusted-release URL validation between extension contexts.

### Added

- Add the CDKTDN site as a background-image regression check.
- Bump the extension version for visual-protection and performance fixes.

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
