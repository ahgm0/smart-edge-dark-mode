<div align="center">
  <img src="icons/icon.svg" alt="Smart Edge Dark Mode icon" width="112">
  <h1>🌙 Smart Edge Dark Mode</h1>
  <p>A lightweight Edge extension that darkens bright websites while respecting native dark themes.</p>
  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-6f42c1?logo=googlechrome&logoColor=white" alt="Manifest V3">
    <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fahgm0%2Fsmart-edge-dark-mode%2Fmain%2Fmanifest.json&query=%24.version&label=Version&color=0078D4&logo=microsoftedge&logoColor=white" alt="Version from manifest.json">
    <img src="https://img.shields.io/badge/Dependencies-None-2ea44f" alt="No dependencies">
  </p>
  <p><a href="README.md">English</a> | <a href="README.vi.md">Tiếng Việt</a></p>
</div>

## ✨ Features

- **Auto mode:** Follow the operating system/Edge color preference, or use a configurable local-time schedule.
- **Manual mode:** Enable or disable dark mode for the exact hostname shown in the popup.
- **Force Dark:** Override native-dark detection for a hostname when detection is incorrect.
- **Dark-mode icon:** Show a dark browser-window icon with a bright crescent symbol in the toolbar and extension listing.
- **Localized interface:** Use Vietnamese when the Edge UI language is Vietnamese; use English for all other locales. Switch between them with the flag button in the popup; your selection is saved.
- **Native-theme protection:** Check common theme attributes/classes and computed `color-scheme` against the effective root/body background, sampling visible wrappers when those backgrounds are transparent. Clearly light surfaces do not count as native dark mode; theme class matching avoids unrelated slugs such as `how-to-test-apps-in-dark-mode`.
- **Mixed-theme handling:** Preserve locally dark or saturated color regions while darkening bright areas; improve the contrast of light neutral borders.
- **Media protection:** Restore the original colors of images, video, SVG, canvas, iframes, and detected inline or stylesheet-defined background images.
- **Responsive startup and SPA support:** Apply dark mode as soon as settings are available, then scan visual protections in short idle-time batches; watch relevant theme and visual changes without repeatedly rescanning the whole page.
- **Sync and fallback:** Store settings in `chrome.storage.sync`, falling back to `chrome.storage.local` if sync storage is unavailable.
- **Update checks:** Check the latest stable GitHub Release on installation, browser startup, and daily. The popup shows whether an update is available and links to the release; unpacked extensions still require a manual download and reload.
- **Automated live-site checks:** Open the popup's **Test websites** page to check all 26 sites from `test_web_list` plus the existing regression sites (32 unique sites total). Temporary test overrides are applied per tab and are not saved.

## 🚀 Install in Microsoft Edge

This extension has published releases on [MS Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/smart-edge-dark-mode/ebfghemllfdefgajfabhmlfkppopghne). Install it from there for automatic updates.

**`Note`**: The update process on MS Edge Add-ons is often slower than the GitHub Release.

## For other chrome-based browsers

This extension is built for Microsoft Edge, but it can also be used in other Chrome-based browsers like Google Chrome, Brave, Vivaldi, etc. The installation process is similar to the one described above for Edge.

1. Download this repository with **Code → Download ZIP** or **Release → Smart Edge Dark Mode (latest) → Download "Source code (zip)"** and extract it, or clone it with Git.
2. Open Your browser's extensions page:
 - Edge: `edge://extensions/`
 - Chrome: `chrome://extensions/`
 - Brave: `brave://extensions/`
 - Vivaldi: `vivaldi://extensions/`
 - Opera / Opera GX: `opera://extensions/`
 - Cốc Cốc: `coccoc://extensions/`

3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Select the extracted `smart-edge-dark-mode` project folder containing `manifest.json` (not the `tests` subfolder).
6. Pin **Smart Edge Dark Mode** from the Extensions menu.
7. Open an HTTP(S) website and select the extension popup to choose Auto or Manual and configure the current hostname. The interface follows Edge's UI language by default; use the flag button to switch languages and save your preference.

The extension checks for stable releases from this GitHub repository and shows update status in its popup. To update an unpacked installation, download and extract the newer release, copy its files into the folder currently loaded by Edge, select **Reload** for the extension at `(your browser)://extensions/`, and refresh the website. Extensions installed through Edge Add-ons are updated by Edge.

## 🧪 Test the extension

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
| Background-image and gradient regressions | [CDKTDN](https://ahgm0.github.io/cdktdn-n3/), [DNTU](https://dntu.edu.vn/) |

### Manual checks

- Enable Manual mode and turn dark mode on for `example.com`.
- Enable a site's own dark theme and verify the popup reports that the extension is skipping it.
- If a site is incorrectly detected as native dark, use **Force Dark** for that hostname.
- Change a site's theme while it is open to verify the extension reacts to SPA theme changes.
- Run the CDKTDN and DNTU regression entries to verify background images, dark image overlays, and branded gradients are handled correctly.

## 🔒 Privacy and permissions

- Page theme detection, styling, and media protection happen locally in your browser. The extension does not collect or transmit page content, browsing history, visited URLs, or hostnames to its developer.
- Settings are stored in Edge sync storage when available, otherwise local storage. A local startup snapshot is maintained; the chosen storage area remains the source of truth. Language preference and update status are stored locally.
- Update checks request public release metadata from this repository's GitHub Releases API. GitHub receives the request as a network service; the extension does not send browsing data or download/execute remote code.
- The optional website test runner opens its listed public sites in background tabs. Per-tab test overrides are temporary and are not saved to extension storage.
- Broad website access is required to apply styles across sites. Browser-internal and other protected pages cannot be modified.

Read the [full Privacy Policy](PRIVACY.md) for the data and permission details.

## 🗂️ Project structure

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

## ⚠️ Limitations

- Host overrides match the exact hostname: `www.example.com` and `example.com` are separate entries.
- Some sites need a login or a saved site preference to show their native dark theme.
- CSS inversion is a lightweight general solution; unusual gradients, embedded content, and site-specific layouts may need extra handling. Dark/saturated gradients and detected dark pseudo-element overlays on images are preserved, along with compact dark panels with light foreground content. Viewport-sized interactive shells and large mixed-content background-image regions are darkened; compact URL-backed images can remain unchanged. Light text over a light ancestor background keeps its original color for contrast.

## 🧭 GitHub repository metadata

Suggested description: **A lightweight Manifest V3 Edge extension that darkens websites while respecting native dark themes.**

Suggested topics: `microsoft-edge-extension`, `manifest-v3`, `dark-mode`, `browser-extension`.

## 📄 License

This project is distributed under the GNU General Public License v3.0. See [LICENSE](LICENSE) for the full text.

See [CHANGELOG.md](CHANGELOG.md) for version history.
