# Changelog

## [1.4.3] - 2026-12-25

- Make icon display correctly.
- Make sticky header background more transparent.
- Make background gradient same main extension color.
- Center text of author.
- Auto update version website version on footer when release check success.
- Check the way to download `.zip` file from GitHub Releases.
- Change website version to 1.4.3.

## [1.4.2] - 2026-12-16

### Changed

- Changed edge icon to real Edge icon.

## [1.4.1] - 2026-12-16

### Added

- Add version numbers on the `Download Button` like `"v1.4.4"` and add progress effect for author

## [1.4.0] - 2026-12-16

### Added

- Include the full installation guide from `README.md` / `README.vi.md` in `#how-it-works`, covering MS Edge Add-ons, manual unpacked installation for Edge and Chromium-based browsers (`edge://`, `chrome://`, `brave://`, `vivaldi://`, `opera://`, `coccoc://`), and unpacked update instructions.

## [1.3.0] - 2026-12-16

### Added

- Automatically detect Microsoft Edge on desktop and mobile (`Edg`, `EdgA`, `EdgiOS`, `Edge`, and `userAgentData` brands) and replace the release download buttons with a direct Microsoft Edge Add-ons Store button.

## [1.2.3] - 2026-12-13

### Changed

- Add other chromium browers sentence.

## [1.2.2] - 2026-12-13

### Fixed

- Version the JavaScript and CSS URLs so browsers load updated release-check behavior after deployment.

## [1.2.1] - 2026-12-13

### Fixed

- Keep download buttons inactive until the latest stable release archive is ready.
- Offer a separate GitHub Releases link when the release check fails.

## [1.2.0] - 2026-12-13

### Changed

- Download the latest stable release archive from GitHub Releases instead of the moving `main` branch.
- Show the detected release version and a localized status when the release check succeeds or fails.

## [1.1.0] - 2026-12-13

### Changed

- Increase website typography across desktop and mobile layouts for improved readability.

## [1.0.0] - 2026-12-13

### Added

- Create a standalone, responsive introduction website for Smart Edge Dark Mode.
- Add English and Vietnamese content with a persistent language switch.
- Add setup guidance, product feature previews, and a concise privacy overview.
- Prepare the repository root for GitHub Pages deployment from the `website-only` branch.
