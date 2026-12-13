# Smart Edge Dark Mode

[English](README.md) | [Tiếng Việt](README.vi.md)

A lightweight Microsoft Edge extension built with Manifest V3. It darkens bright websites while trying to preserve native dark themes, colorful UI, media, and readable borders.

**Current version:** `1.4.2`

**Dependencies:** None

## Features

- **Auto mode:** Follow the operating system/Edge color preference, or use a configurable local-time schedule.
- **Manual mode:** Enable or disable dark mode for the exact hostname shown in the popup.
- **Force Dark:** Override native-dark detection for a hostname when detection is incorrect.
- **Dark-mode icon:** Show a dark browser-window icon with a bright crescent symbol in the toolbar and extension listing.
- **Localized interface:** Use Vietnamese when the Edge UI language is Vietnamese; use English for all other locales. Switch between them with the flag button in the popup; your selection is saved.
- **Native-theme protection:** Check common theme attributes/classes, computed `color-scheme`, and root/body background luminance. Theme class matching avoids false positives from unrelated slugs such as `how-to-test-apps-in-dark-mode`.
- **Mixed-theme handling:** Preserve locally dark or saturated color regions while darkening bright areas; improve the contrast of light neutral borders.
- **Media protection:** Restore the original colors of images, video, SVG, canvas, iframes, and detected inline or stylesheet-defined background images.
- **Responsive startup and SPA support:** Apply dark mode as soon as settings are available, then scan visual protections in short idle-time batches; watch relevant theme and visual changes without repeatedly rescanning the whole page.
- **Sync and fallback:** Store settings in `chrome.storage.sync`, falling back to `chrome.storage.local` if sync storage is unavailable.
- **Update checks:** Check the latest stable GitHub Release on installation, browser startup, and daily. The popup shows whether an update is available and links to the release; unpacked extensions still require a manual download and reload.
- **Automated live-site checks:** Open the popup's **Test websites** page to check light sites, native-dark-capable sites, and mixed-theme pages. Temporary test overrides are applied per tab and are not saved.

## Install in Microsoft Edge

1. Download this repository with **Code → Download ZIP** and extract it, or clone it with Git.
2. Open `edge://extensions/`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Select the extracted `smart-edge-dark-mode` project folder containing `manifest.json` (not the `tests` subfolder).
6. Pin **Smart Edge Dark Mode** from the Extensions menu.
7. Open an HTTP(S) website and select the extension popup to choose Auto or Manual and configure the current hostname. The interface follows Edge's UI language by default; use the flag button to switch languages and save your preference.

The extension checks for stable releases from this GitHub repository and shows update status in its popup. To update an unpacked installation, download and extract the newer release, copy its files into the folder currently loaded by Edge, select **Reload** for the extension at `edge://extensions/`, and refresh the website. Extensions installed through Edge Add-ons are updated by Edge.

## Test the extension

### Automated site checks

1. Load the unpacked extension using the steps above.
2. Set GitHub, YouTube, and Reddit to their own dark themes before testing those entries.
3. Open the extension popup and select **Test websites**.
4. Select **Run tests**. The runner opens each site in a background tab, reads the extension's detected/applied state, and closes the test tabs.

Native-dark results depend on the site's current theme, cookies, and sign-in state. The runner reports when a site is still in light mode instead of treating that as a detector failure.

| Category | Test sites |
| --- | --- |
| Light-page controls | [Example Domain](https://example.com/), [W3C](https://www.w3.org/) |
| Native dark mode (enable it on the site first) | [GitHub](https://github.com/), [YouTube](https://www.youtube.com/), [Reddit](https://www.reddit.com/) |
| Mixed light/dark surfaces | [Toolesh](https://toolesh.com/scribd-document-downloader/), [BrowserStack](https://www.browserstack.com/guide/how-to-test-apps-in-dark-mode) |
| Background-image regression | [CDKTDN](https://ahgm0.github.io/cdktdn-n3/) |

### Manual checks

- Enable Manual mode and turn dark mode on for `example.com`.
- Enable a site's own dark theme and verify the popup reports that the extension is skipping it.
- If a site is incorrectly detected as native dark, use **Force Dark** for that hostname.
- Change a site's theme while it is open to verify the extension reacts to SPA theme changes.
- Run the CDKTDN regression entry to verify stylesheet-defined background images are detected.

## Privacy and permissions

- The extension has no analytics or extension-operated server. It reads page theme signals and adjusts the page locally.
- Update checks contact the public GitHub Releases API for this repository only. They do not send visited URLs, hostnames, settings, or other browsing data. The extension does not download or install code automatically.
- The interface language follows Edge's UI locale by default; a manual language choice is stored locally and is not transmitted.
- Settings (mode, schedule, and hostname overrides) use sync storage when available, otherwise local storage. A local snapshot is also maintained to make page startup faster; the selected storage area remains the source of truth.
- The automated runner opens the listed public sites in background tabs. Its temporary per-tab test settings are not written to extension storage.
- The extension requests access to all website URLs so its content script can work across sites. Browser-internal and other protected pages cannot be modified.

## Project structure

```text
smart-edge-dark-mode/
├── manifest.json
├── localization.js
├── _locales/
│   ├── en/messages.json
│   └── vi/messages.json
├── icons/
│   ├── icon.svg
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
├── background.js
├── shared.js
├── content.js
├── dark.css
├── popup.html
├── popup.css
├── popup.js
├── README.md
├── README.vi.md
├── CHANGELOG.md
└── tests/
    ├── runner.html
    ├── runner.css
    ├── runner.js
    ├── sites.json
    ├── shared.test.js
    └── update-check.test.js
```

Run the unit tests with `node --test tests/*.test.js`.

## Limitations

- Host overrides match the exact hostname: `www.example.com` and `example.com` are separate entries.
- Some sites need a login or a saved site preference to show their native dark theme.
- CSS inversion is a lightweight general solution; pseudo-element backgrounds, unusual gradients, embedded content, and site-specific layouts may need a per-site override. A detected background-image region is preserved as a whole, including its overlaid text.

## GitHub repository metadata

Suggested description: **A lightweight Manifest V3 Edge extension that darkens websites while respecting native dark themes.**

Suggested topics: `microsoft-edge-extension`, `manifest-v3`, `dark-mode`, `browser-extension`.

## License

No license has been selected yet. Add a license before granting permission for others to reuse or redistribute this project.

See [CHANGELOG.md](CHANGELOG.md) for version history.
