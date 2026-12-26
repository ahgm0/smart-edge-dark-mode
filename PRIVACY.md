# Privacy Policy for Smart Edge Dark Mode

Last updated: December 14, 2026

**Smart Edge Dark Mode** is a Microsoft Edge browser extension developed by **ahgm0** (`https://github.com/ahgm0/smart-edge-dark-mode`). This privacy policy explains how the extension handles data when you install and use it.

## 1. Data collection and webpage processing

Smart Edge Dark Mode does not operate analytics or a developer-owned server and does not collect, sell, rent, or transmit personal information, browsing history, credentials, financial data, visited URLs, hostnames, or webpage content to the developer.

The content script locally reads page theme signals and visual elements to apply dark styling and protect media. This processing takes place in the browser; page content is not sent to the developer.

## 2. Local and synced extension storage

The extension stores the following data in browser extension storage:

* **Settings:** Operating mode, automatic strategy, schedule times, and per-hostname overrides.
* **Interface language:** The selected language (`en` or `vi`).
* **Update status:** Public release version/link and the last-check result/time.
* **Startup snapshot:** A local copy of settings used to start page styling promptly. The selected settings storage area remains the source of truth.

Settings use `chrome.storage.sync` when available, with fallback to `chrome.storage.local`. Sync data is handled by the browser provider under the user's Edge profile and settings.

## 3. Network requests

* **GitHub Releases API:** The background service worker requests public release metadata from `https://api.github.com/repos/ahgm0/smart-edge-dark-mode/releases/latest` periodically (approximately every 24 hours) or when you select **Check now**. The request retrieves release information and does not download or execute remote code. As with any network request, GitHub may receive standard connection metadata such as the request's IP address.
* **Website test runner:** If you run the optional tests, it opens the selected public websites in background tabs. Temporary per-tab test settings are not saved to extension storage. Those websites receive their normal browser requests when opened.

## 4. Permissions

* **`storage`:** Saves settings and operational state in sync or local extension storage.
* **`alarms`:** Schedules periodic update checks.
* **`activeTab`:** Allows the popup to read the current tab's URL and communicate with its content script after user interaction.
* **`tabs`:** Allows broadcasting setting updates to active tabs, managing the optional website test runner tabs, and tracking/closing the one-time update notice tab.
* **Host access (`<all_urls>`):** Allows the content script and stylesheet to operate on websites. Browser-internal and other protected pages are not accessible to the extension.

## 5. Contact

For questions or feedback, open an issue on the official GitHub repository: `https://github.com/ahgm0/smart-edge-dark-mode/issues`.