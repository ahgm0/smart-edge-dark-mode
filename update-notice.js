const params = new URLSearchParams(location.search);
const AUTO_CLOSE_MS = (
  globalThis.SmartEdgeDarkMode
  && Number.isFinite(SmartEdgeDarkMode.UPDATE_NOTICE_CLOSE_MS)
)
  ? SmartEdgeDarkMode.UPDATE_NOTICE_CLOSE_MS
  : (Number(params.get("closeMs")) || 30000);

const AUTO_CLOSE_SECONDS = Math.max(1, Math.round(AUTO_CLOSE_MS / 1000));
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
  if (
    globalThis.chrome
    && chrome.runtime
    && typeof chrome.runtime.getManifest === "function"
  ) {
    try {
      return chrome.runtime.getManifest();
    } catch {
      return null;
    }
  }
  return null;
}

function appendInlineFormatted(parent, text) {
  const parts = String(text).split(/(`[^`]+`)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      const code = document.createElement("code");
      code.textContent = part.slice(1, -1);
      parent.appendChild(code);
    } else {
      parent.appendChild(document.createTextNode(part));
    }
  }
}

function renderMarkdownChangelog(container, markdown) {
  container.textContent = "";
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  let currentList = null;
  let bulletCount = 0;

  const flushList = () => {
    currentList = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushList();
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const level = headingMatch[1].length;
      const heading = document.createElement(level === 3 ? "h3" : "h2");
      appendInlineFormatted(heading, headingMatch[2]);
      container.appendChild(heading);
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!currentList) {
        currentList = document.createElement("ul");
        container.appendChild(currentList);
      }
      const li = document.createElement("li");
      appendInlineFormatted(li, bulletMatch[1]);
      currentList.appendChild(li);
      bulletCount += 1;
      continue;
    }

    flushList();
    const p = document.createElement("p");
    appendInlineFormatted(p, trimmed);
    container.appendChild(p);
  }

  return bulletCount;
}

function renderNotesFallback(notes) {
  if (!notesContentEl) return;
  const items = Array.isArray(notes) && notes.length > 0
    ? notes
    : ["Không có ghi chú thay đổi từ bản release ổn định."];
  notesContentEl.textContent = "";

  if (notesListEl) {
    notesListEl.textContent = "";
    for (const item of items) {
      const li = document.createElement("li");
      appendInlineFormatted(li, String(item));
      notesListEl.appendChild(li);
    }
    notesListEl.hidden = false;
  } else {
    const ul = document.createElement("ul");
    for (const item of items) {
      const li = document.createElement("li");
      appendInlineFormatted(li, String(item));
      ul.appendChild(li);
    }
    notesContentEl.appendChild(ul);
  }

  if (notesCountEl) {
    notesCountEl.textContent = `${items.length} mục`;
  }
}

async function init() {
  const manifest = getExtensionManifest();
  let version = params.get("v") || (manifest ? manifest.version : "") || "latest";
  let fromVersion = params.get("from") || "";
  let releaseUrl = params.get("url") || "";
  let rawBody = "";
  let notes = [];
  let shouldClearStoredNotice = false;

  if (globalThis.chrome?.storage?.local?.get) {
    try {
      const stored = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
      const notice = stored[UPDATE_NOTICE_KEY];
      if (notice && typeof notice === "object") {
        version = notice.version || version;
        fromVersion = notice.previousVersion || fromVersion;
        releaseUrl = notice.releaseUrl || releaseUrl;
        if (typeof notice.body === "string" && notice.body.trim()) {
          rawBody = notice.body;
        }
        if (Array.isArray(notice.notes)) {
          notes = notice.notes;
        }
        shouldClearStoredNotice = true;
      }
    } catch (error) {
      console.error("Failed to read update notice from storage:", error);
    }
  }

  if (!rawBody && notes.length === 0 && params.has("notes")) {
    try {
      const parsed = JSON.parse(params.get("notes") || "[]");
      if (Array.isArray(parsed)) {
        notes = parsed;
      }
    } catch {
      // Bỏ qua query notes không hợp lệ
    }
  }

  if (titleEl) {
    titleEl.textContent = `Đã cập nhật lên v${version}`;
  }
  if (subtitleEl) {
    subtitleEl.textContent = fromVersion && fromVersion !== version
      ? `Từ v${fromVersion} • Tự đóng sau ${AUTO_CLOSE_SECONDS} giây`
      : `Bản phát hành ổn định • Tự đóng sau ${AUTO_CLOSE_SECONDS} giây`;
  }
  if (closeBtnEl) {
    closeBtnEl.textContent = `Đóng ngay (${AUTO_CLOSE_SECONDS}s)`;
  }

  if (notesContentEl) {
    if (rawBody) {
      if (notesListEl) notesListEl.hidden = true;
      const count = renderMarkdownChangelog(notesContentEl, rawBody);
      if (notesCountEl) {
        notesCountEl.textContent = count > 0 ? `${count} thay đổi` : "";
      }
    } else {
      renderNotesFallback(notes);
    }
  }

  if (shouldClearStoredNotice && globalThis.chrome?.storage?.local?.remove) {
    try {
      await chrome.storage.local.remove(UPDATE_NOTICE_KEY);
    } catch {
      // Bỏ qua lỗi dọn storage
    }
  }

  const homepageUrl = (manifest && manifest.homepage_url) || FALLBACK_HOMEPAGE_URL;
  if (
    releaseLinkEl
    && releaseUrl
    && globalThis.SmartEdgeDarkMode
    && SmartEdgeDarkMode.isTrustedReleaseUrl(releaseUrl, homepageUrl)
  ) {
    releaseLinkEl.href = new URL(releaseUrl).href;
    releaseLinkEl.hidden = false;
  }
}

let closed = false;
async function closeNotice() {
  if (closed) return;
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
    // Fallback sang window.close() khi không ở tab extension
  }

  try {
    window.close();
  } catch {
    // Bỏ qua nếu bị chặn
  }

  if (closeBtnEl) {
    closeBtnEl.textContent = "Đã hết giờ (không thể tự đóng tab này)";
    closeBtnEl.disabled = true;
  }
}

const timer = setTimeout(() => {
  void closeNotice();
}, AUTO_CLOSE_MS);

closeBtnEl?.addEventListener("click", () => {
  clearTimeout(timer);
  void closeNotice();
});

void init();