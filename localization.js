const LANGUAGE_PREFERENCE_KEY = "smartEdgeDarkModeLanguage";
const SUPPORTED_LANGUAGES = ["en", "vi"];
const uiLanguage = chrome.i18n.getUILanguage();
let currentLanguage = /^vi(?:[-_]|$)/i.test(uiLanguage) ? "vi" : "en";
let messages = null;

function getSubstitutions(substitutions) {
  if (Array.isArray(substitutions)) {
    return substitutions.map(value => String(value));
  }
  return substitutions === undefined ? [] : [String(substitutions)];
}

window.localize = (key, substitutions) => {
  const message = messages && messages[key] && messages[key].message;
  if (message) {
    const values = getSubstitutions(substitutions);
    return message.replace(/\$([1-9])/g, (placeholder, index) => {
      const value = values[Number(index) - 1];
      return value === undefined ? placeholder : value;
    });
  }

  const values = substitutions === undefined
    ? undefined
    : Array.isArray(substitutions)
      ? getSubstitutions(substitutions)
      : String(substitutions);
  return chrome.i18n.getMessage(key, values) || key;
};

function applyLanguage() {
  document.documentElement.lang = currentLanguage;
  document.querySelectorAll("[data-i18n]").forEach(element => {
    element.textContent = window.localize(element.dataset.i18n);
  });

  const languageToggle = document.getElementById("languageToggle");
  const languageCode = document.getElementById("languageCode");
  if (languageToggle && languageCode) {
    languageToggle.disabled = !messages;
    const targetLanguage = currentLanguage === "vi" ? "en" : "vi";
    const label = window.localize(
      targetLanguage === "vi" ? "switchToVietnamese" : "switchToEnglish"
    );
    languageToggle.setAttribute("aria-label", label);
    languageToggle.title = label;
    languageCode.textContent = currentLanguage.toUpperCase();
    document.querySelectorAll("[data-language-flag]").forEach(flag => {
      if (flag.dataset.languageFlag === currentLanguage) {
        flag.removeAttribute("hidden");
      } else {
        flag.setAttribute("hidden", "");
      }
    });
  }
}

async function loadMessages(language) {
  const response = await fetch(chrome.runtime.getURL(`_locales/${language}/messages.json`));
  if (!response.ok) {
    throw new Error(`Could not load the ${language} language catalog (${response.status}).`);
  }
  return response.json();
}

window.getInterfaceLanguage = () => currentLanguage;
window.setInterfaceLanguage = async language => {
  if (!SUPPORTED_LANGUAGES.includes(language)) {
    throw new Error(`Unsupported interface language: ${language}`);
  }
  if (language === currentLanguage) {
    return;
  }

  const nextMessages = await loadMessages(language);
  await chrome.storage.local.set({ [LANGUAGE_PREFERENCE_KEY]: language });
  currentLanguage = language;
  messages = nextMessages;
  applyLanguage();
  window.dispatchEvent(new Event("smart-edge-language-changed"));
};

applyLanguage();
window.localizationReady = (async () => {
  const preference = await chrome.storage.local.get(LANGUAGE_PREFERENCE_KEY);
  const savedLanguage = preference[LANGUAGE_PREFERENCE_KEY];
  if (SUPPORTED_LANGUAGES.includes(savedLanguage)) {
    currentLanguage = savedLanguage;
  }
  messages = await loadMessages(currentLanguage);
  applyLanguage();
})();
