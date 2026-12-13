# Privacy Policy for Smart Edge Dark Mode

Last updated: December 13, 2026

**Smart Edge Dark Mode** is a Microsoft Edge browser extension developed by **ahgm0** (`https://github.com/ahgm0/smart-edge-dark-mode`). This privacy policy explains how the extension handles data when you install and use it.

## 1. Data We Collect

Smart Edge Dark Mode **does not** collect, sell, rent, or transmit personally identifiable information, browsing history, credentials, financial data, or webpage content to any developer-owned server or third-party analytics service.

## 2. Local and Synced Extension Storage

All user preferences and operational states are stored locally in your browser or synced through your Edge profile storage:

* **Extension settings:** Operating mode (`auto` or `manual`), automatic strategy (`system` or `schedule`), schedule start/end times, and per-hostname site overrides (`enabled` or `forceDark`).
* **Interface language:** Your selected UI language (`en` or `vi`).
* **Update check status:** The result of the latest release check (such as version comparison status, release link, and last-checked timestamp).

Settings are stored via `chrome.storage.sync` when available, with automatic fallback to `chrome.storage.local`.

## 3. Network Requests and Update Checks

* **Webpage styling and protection:** Content scripts run on `http` and `https` pages to detect existing dark themes, apply dark mode styles, and preserve media and visual regions locally inside your browser.
* **GitHub Releases API:** To notify you of new extension versions, the background service worker queries the public GitHub Releases endpoint (`https://api.github.com/repos/ahgm0/smart-edge-dark-mode/releases/latest`) periodically (every 24 hours via `chrome.alarms`) or when you manually click **Check now**. This request only retrieves public release metadata (such as tag name and publish date) and does not download or execute remote code.

## 4. Permissions Summary

* **`storage`:** Saves user settings, language preference, per-site overrides, and update-check status.
* **`alarms`:** Schedules periodic background update checks.
* **`activeTab` and `scripting`:** Reads the active tab's status and applies settings or per-site overrides cleanly.
* **Host permissions (`<all_urls>`):** Enables dark mode styling, native dark theme detection, and visual protection across websites you visit, as well as querying public GitHub release metadata.

## 5. Contact

If you have questions or feedback regarding this privacy policy or the extension, please open an issue on the official GitHub repository: `https://github.com/ahgm0/smart-edge-dark-mode/issues`.