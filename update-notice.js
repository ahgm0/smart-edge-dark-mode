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

function renderNotes(notes) {
  if (!notesListEl) return;
  notesListEl.textContent = "";
  const items = Array.isArray(notes) && notes.length > 0
    ? notes
    : ["Không có ghi chú thay đổi từ bản release ổn định."];

  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = String(item);
    notesListEl.appendChild(li);
  }
}

async function init() {
  const manifest = getExtensionManifest();
  let version = params.get("v") || (manifest ? manifest.version : "") || "latest";
  let fromVersion = params.get("from") || "";
  let releaseUrl = params.get("url") || "";
  let notes = [];

  if (globalThis.chrome?.storage?.local?.get) {
    try {
      const stored = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
      const notice = stored[UPDATE_NOTICE_KEY];
      if (notice && typeof notice === "object") {
        version = notice.version || version;
        fromVersion = notice.previousVersion || fromVersion;
        releaseUrl = notice.releaseUrl || releaseUrl;
        if (Array.isArray(notice.notes)) {
          notes = notice.notes;
        }
      }
    } catch (error) {
      console.error("Failed to read update notice from storage:", error);
    }
  }

  if (notes.length === 0 && params.has("notes")) {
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
    subtitleEl.textContent = fromVersion
      ? `Từ v${fromVersion} • Tự đóng sau ${AUTO_CLOSE_SECONDS} giây`
      : `Bản phát hành ổn định • Tự đóng sau ${AUTO_CLOSE_SECONDS} giây`;
  }
  if (closeBtnEl) {
    closeBtnEl.textContent = `Đóng ngay (${AUTO_CLOSE_SECONDS}s)`;
  }

  renderNotes(notes);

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