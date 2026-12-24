const params = new URLSearchParams(location.search);
const DEFAULT_AUTO_CLOSE_MS = 30_000;
const configuredCloseMs = Number(globalThis.SmartEdgeDarkMode?.UPDATE_NOTICE_CLOSE_MS);
const requestedCloseMs = Number(params.get("closeMs"));
const AUTO_CLOSE_MS = Number.isFinite(configuredCloseMs) && configuredCloseMs > 0
  ? configuredCloseMs
  : Number.isFinite(requestedCloseMs) && requestedCloseMs > 0
    ? Math.min(requestedCloseMs, 300_000)
    : DEFAULT_AUTO_CLOSE_MS;
const AUTO_CLOSE_SECONDS = Math.max(1, Math.ceil(AUTO_CLOSE_MS / 1000));

const UPDATE_NOTICE_KEY = "smartEdgeDarkModeUpdateNotice";
const FALLBACK_HOMEPAGE_URL = "https://github.com/ahgm0/smart-edge-dark-mode";

const titleEl = document.getElementById("title");
const subtitleEl = document.getElementById("subtitle");
const notesContentEl = document.getElementById("notesContent");
const notesCountEl = document.getElementById("notesCount");
const notesListEl = document.getElementById("notesList");
const releaseLinkEl = document.getElementById("releaseLink");
const closeBtnEl = document.getElementById("closeBtn");
const meterFillEl = document.getElementById("meterFill");

if (meterFillEl) {
  meterFillEl.style.setProperty("--auto-close-duration", `${AUTO_CLOSE_MS}ms`);
}

function getExtensionManifest() {
  if (!globalThis.chrome?.runtime
    || typeof chrome.runtime.getManifest !== "function") {
    return null;
  }

  try {
    return chrome.runtime.getManifest();
  } catch {
    return null;
  }
}

function normalizeVersion(value) {
  return typeof value === "string" ? value.trim().replace(/^v/i, "") : "";
}

function sameVersion(left, right) {
  const a = normalizeVersion(left);
  const b = normalizeVersion(right);
  return Boolean(a && b && a === b);
}

function appendInlineFormatted(parent, value) {
  const text = String(value);
  const tokenPattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  let lastIndex = 0;

  for (const match of text.matchAll(tokenPattern)) {
    const token = match[0];
    const index = match.index;

    if (index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, index)));
    }

    if (token.startsWith("`") && token.endsWith("`")) {
      const code = document.createElement("code");
      code.textContent = token.slice(1, -1);
      parent.appendChild(code);
    } else if (token.startsWith("**") && token.endsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = token.slice(2, -2);
      parent.appendChild(strong);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      const emphasis = document.createElement("em");
      emphasis.textContent = token.slice(1, -1);
      parent.appendChild(emphasis);
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        try {
          const url = new URL(linkMatch[2]);
          if (url.protocol === "https:" || url.protocol === "http:") {
            const link = document.createElement("a");
            link.textContent = linkMatch[1];
            link.href = url.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            parent.appendChild(link);
          } else {
            parent.appendChild(document.createTextNode(token));
          }
        } catch {
          parent.appendChild(document.createTextNode(token));
        }
      }
    }

    lastIndex = index + token.length;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function renderMarkdownChangelog(container, markdown) {
  container.textContent = "";

  const lines = String(markdown || "")
    .replace(/\r\n?/g, "\n")
    .split("\n");

  let currentList = null;
  let currentListType = "";
  let itemCount = 0;

  const flushList = () => {
    currentList = null;
    currentListType = "";
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushList();
      continue;
    }

    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      flushList();
      container.appendChild(document.createElement("hr"));
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const headingLevel = headingMatch[1].length;
      const heading = document.createElement(headingLevel <= 2 ? "h2" : "h3");
      appendInlineFormatted(heading, headingMatch[2]);
      container.appendChild(heading);
      continue;
    }

    const unorderedMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    const listMatch = unorderedMatch || orderedMatch;

    if (listMatch) {
      const listType = orderedMatch ? "ol" : "ul";
      if (!currentList || currentListType !== listType) {
        flushList();
        currentList = document.createElement(listType);
        currentListType = listType;
        container.appendChild(currentList);
      }

      const item = document.createElement("li");
      appendInlineFormatted(item, listMatch[1]);
      currentList.appendChild(item);
      itemCount += 1;
      continue;
    }

    const quoteMatch = trimmed.match(/^>\s?(.+)$/);
    if (quoteMatch) {
      flushList();
      const quote = document.createElement("blockquote");
      appendInlineFormatted(quote, quoteMatch[1]);
      container.appendChild(quote);
      continue;
    }

    flushList();
    const paragraph = document.createElement("p");
    appendInlineFormatted(paragraph, trimmed);
    container.appendChild(paragraph);
  }

  return itemCount;
}

function renderNotesFallback(notes) {
  if (!notesContentEl) {
    return;
  }

  const items = Array.isArray(notes)
    ? notes.filter(item => typeof item === "string" && item.trim())
    : [];

  notesContentEl.textContent = "";
  if (notesListEl) {
    notesListEl.textContent = "";
    notesListEl.hidden = true;
  }

  if (items.length === 0) {
    return false;
  }

  const list = document.createElement("ul");
  for (const item of items) {
    const li = document.createElement("li");
    appendInlineFormatted(li, item);
    list.appendChild(li);
  }
  notesContentEl.appendChild(list);

  if (notesCountEl) {
    notesCountEl.textContent = `${items.length} mục`;
  }

  return true;
}

function renderEmptyState(message) {
  if (notesContentEl) {
    notesContentEl.textContent = "";
    const paragraph = document.createElement("p");
    paragraph.className = "empty-state";
    paragraph.textContent = message;
    notesContentEl.appendChild(paragraph);
  }

  if (notesListEl) {
    notesListEl.hidden = true;
    notesListEl.textContent = "";
  }

  if (notesCountEl) {
    notesCountEl.textContent = "";
  }
}

function isTrustedReleaseUrlForVersion(value, homepageUrl, version) {
  if (!value || !globalThis.SmartEdgeDarkMode
    || typeof SmartEdgeDarkMode.isTrustedReleaseUrl !== "function"
    || !SmartEdgeDarkMode.isTrustedReleaseUrl(value, homepageUrl)) {
    return false;
  }

  try {
    const url = new URL(value);
    const tag = decodeURIComponent(url.pathname.split("/").pop() || "");
    return sameVersion(tag, version);
  } catch {
    return false;
  }
}

async function init() {
  const manifest = getExtensionManifest();
  const manifestVersion = manifest && manifest.version ? manifest.version : "";
  const requestedVersion = params.get("v") || "";
  const version = manifestVersion || requestedVersion || "latest";
  let fromVersion = "";
  let releaseVersion = "";
  let releaseUrl = "";
  let body = "";
  let notes = [];
  let changelogAvailable = false;
  let noticeWasRead = false;

  if (globalThis.chrome?.storage?.local?.get) {
    try {
      const stored = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
      const notice = stored[UPDATE_NOTICE_KEY];

      if (notice && typeof notice === "object") {
        noticeWasRead = true;

        // Ignore legacy or stale notice data unless its release tag matches the
        // installed version. Older code stored notes from /releases/latest here.
        if (sameVersion(notice.version, version)
          && sameVersion(notice.releaseVersion, version)) {
          fromVersion = typeof notice.previousVersion === "string"
            ? notice.previousVersion
            : "";
          releaseVersion = notice.releaseVersion;
          releaseUrl = typeof notice.releaseUrl === "string" ? notice.releaseUrl : "";
          body = typeof notice.body === "string" ? notice.body.trim() : "";
          notes = Array.isArray(notice.notes) ? notice.notes : [];
          changelogAvailable = notice.changelogAvailable === true;
        }
      }
    } catch (error) {
      console.error("Smart Edge Dark Mode could not read the update notice:", error);
    }
  }

  if (titleEl) {
    titleEl.textContent = `Đã cập nhật lên v${version}`;
  }

  if (subtitleEl) {
    subtitleEl.textContent = fromVersion && !sameVersion(fromVersion, version)
      ? `Từ v${fromVersion} • Tự đóng sau ${AUTO_CLOSE_SECONDS} giây`
      : `Bản phát hành ổn định • Tự đóng sau ${AUTO_CLOSE_SECONDS} giây`;
  }

  if (closeBtnEl) {
    closeBtnEl.textContent = `Đóng ngay (${AUTO_CLOSE_SECONDS}s)`;
  }

  if (body && changelogAvailable && sameVersion(releaseVersion, version)) {
    const itemCount = renderMarkdownChangelog(notesContentEl, body);
    if (notesListEl) {
      notesListEl.hidden = true;
      notesListEl.textContent = "";
    }
    if (notesCountEl) {
      notesCountEl.textContent = itemCount > 0 ? `${itemCount} thay đổi` : "Changelog";
    }
  } else if (changelogAvailable && sameVersion(releaseVersion, version)
    && renderNotesFallback(notes)) {
    // Fallback for releases whose API response contains notes but no Markdown body.
  } else if (changelogAvailable && sameVersion(releaseVersion, version)) {
    renderEmptyState(`Release v${version} chưa có nội dung changelog.`);
  } else {
    renderEmptyState(
      `Chưa tìm thấy changelog của đúng phiên bản v${version}. Nội dung từ release khác sẽ không được hiển thị nhầm.`
    );
  }

  const homepageUrl = (manifest && manifest.homepage_url) || FALLBACK_HOMEPAGE_URL;
  if (releaseLinkEl) {
    if (isTrustedReleaseUrlForVersion(releaseUrl, homepageUrl, version)) {
      releaseLinkEl.href = new URL(releaseUrl).href;
      releaseLinkEl.hidden = false;
    } else {
      releaseLinkEl.removeAttribute("href");
      releaseLinkEl.hidden = true;
    }
  }

  // Clear both valid and stale records after reading. The background worker writes
  // the record only once before opening this tab, avoiding a storage race.
  if (noticeWasRead && globalThis.chrome?.storage?.local?.remove) {
    try {
      await chrome.storage.local.remove(UPDATE_NOTICE_KEY);
    } catch (error) {
      console.error("Smart Edge Dark Mode could not clear the update notice:", error);
    }
  }
}

let closed = false;
async function closeNotice() {
  if (closed) {
    return;
  }
  closed = true;

  try {
    if (globalThis.chrome?.tabs?.getCurrent && globalThis.chrome?.tabs?.remove) {
      const tab = await chrome.tabs.getCurrent();
      if (tab && typeof tab.id === "number") {
        await chrome.tabs.remove(tab.id);
        return;
      }
    }
  } catch {
    // Fall through to window.close() when the tabs API cannot close this page.
  }

  try {
    window.close();
  } catch {
    // The browser may prevent scripts from closing a tab it did not open.
  }

  if (closeBtnEl) {
    closeBtnEl.textContent = "Không thể tự đóng tab này";
    closeBtnEl.disabled = true;
  }
}

const autoCloseTimer = setTimeout(() => {
  void closeNotice();
}, AUTO_CLOSE_MS);

closeBtnEl?.addEventListener("click", () => {
  clearTimeout(autoCloseTimer);
  void closeNotice();
});

void init().catch(error => {
  console.error("Smart Edge Dark Mode could not render the update notice:", error);
  renderEmptyState("Không thể tải nội dung thông báo cập nhật.");
});
