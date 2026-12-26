const runButton = document.getElementById("run");
const summary = document.getElementById("summary");
const results = document.getElementById("results");
const TAB_LOAD_TIMEOUT_MS = 45000;

function sendRuntimeMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, response => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response || !response.ok) {
        reject(new Error(response && response.error
          ? response.error
          : window.localize("runnerNoResponse")));
        return;
      }
      resolve(response);
    });
  });
}

function sendTabMessage(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, { frameId: 0 }, response => {
      if (chrome.runtime.lastError) {
        reject(new Error(window.localize("runnerContentUnavailable")));
        return;
      }
      if (!response || !response.ok) {
        reject(new Error(response && response.error
          ? response.error
          : window.localize("runnerNoStatus")));
        return;
      }
      resolve(response);
    });
  });
}

function createBackgroundTab(url) {
  return new Promise((resolve, reject) => {
    chrome.tabs.create({ url, active: false }, tab => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(tab);
    });
  });
}

function waitForTab(tabId) {
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (error, tab) => {
      if (finished) {
        return;
      }
      finished = true;
      clearTimeout(timeout);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      if (error) {
        reject(error);
      } else {
        resolve(tab);
      }
    };
    const onUpdated = (updatedTabId, changeInfo, tab) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") {
        finish(null, tab);
      }
    };
    const onRemoved = removedTabId => {
      if (removedTabId === tabId) {
        finish(new Error(window.localize("runnerContentUnavailable")));
      }
    };
    const timeout = setTimeout(
      () => finish(new Error(window.localize("runnerTabLoadTimeout"))),
      TAB_LOAD_TIMEOUT_MS
    );

    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    chrome.tabs.get(tabId, tab => {
      if (chrome.runtime.lastError) {
        finish(new Error(chrome.runtime.lastError.message));
      } else if (tab && tab.status === "complete") {
        finish(null, tab);
      }
    });
  });
}

function closeTab(tabId) {
  return new Promise(resolve => {
    chrome.tabs.remove(tabId, () => {
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

function makeTemporarySettings(settings, hostname) {
  const overrides = { ...settings.overrides };
  overrides[hostname] = {
    ...(overrides[hostname] || {}),
    enabled: true,
    forceDark: false
  };
  return {
    ...settings,
    mode: "manual",
    overrides
  };
}

function evaluateExpectation(test, status) {
  if (test.expected === "light") {
    return {
      passed: status.nativeDark === false && status.applied === true,
      detail: status.nativeDark
        ? window.localize("runnerLightNativeDark")
        : status.applied
          ? window.localize("runnerLightApplied")
          : window.localize("runnerLightNotApplied")
    };
  }

  if (test.expected === "native-dark") {
    return {
      passed: status.nativeDark === true && status.skipped === true && status.applied === false,
      detail: status.nativeDark
        ? window.localize("runnerNativeSkipped")
        : window.localize("runnerNativeMissing")
    };
  }

  if (test.expected === "adaptive") {
    const skippedNativeDark = status.nativeDark === true
      && status.skipped === true
      && status.applied === false;
    const appliedToLightPage = status.nativeDark === false
      && status.skipped === false
      && status.applied === true;
    return {
      passed: skippedNativeDark || appliedToLightPage,
      detail: skippedNativeDark
        ? window.localize("runnerAdaptiveSkipped")
        : appliedToLightPage
          ? window.localize("runnerAdaptiveApplied")
          : window.localize("runnerAdaptiveInvalid")
    };
  }

  if (test.expected === "background-media") {
    return {
      passed: status.nativeDark === false
        && status.applied === true
        && status.protectedBackgrounds > 0,
      detail: status.protectedBackgrounds > 0
        ? window.localize("runnerBackgroundProtected", status.protectedBackgrounds)
        : window.localize("runnerBackgroundMissing")
    };
  }

  return {
    passed: status.nativeDark === false
      && status.applied === true
      && status.protectedRegions > 0,
    detail: status.protectedRegions > 0
      ? window.localize("runnerMixedProtected", status.protectedRegions)
      : window.localize("runnerMixedMissing")
  };
}

function renderResult(test, result) {
  const card = document.createElement("article");
  card.className = `result ${result.passed ? "pass" : "fail"}`;

  const top = document.createElement("div");
  top.className = "result-top";
  const title = document.createElement("strong");
  title.textContent = window.localize(test.nameKey);
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = window.localize(result.passed ? "runnerPassBadge" : "runnerFailBadge");
  top.append(title, badge);

  const group = document.createElement("p");
  group.textContent = `${window.localize(test.groupKey)} · ${result.detail}`;
  const setup = document.createElement("p");
  setup.textContent = `${window.localize("runnerSetupLabel")} ${window.localize(test.setupKey)}`;
  const link = document.createElement("a");
  link.href = test.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = test.url;

  card.append(top, group, setup, link);
  results.append(card);
}

async function runOneTest(test, baseSettings) {
  let tab;
  try {
    tab = await createBackgroundTab(test.url);
    const loadedTab = await waitForTab(tab.id);
    const hostname = new URL(loadedTab.url || test.url).hostname;
    const response = await sendTabMessage(tab.id, {
      type: "SEDM_UPDATE_SETTINGS",
      settings: makeTemporarySettings(baseSettings, hostname)
    });
    const result = evaluateExpectation(test, response.status);
    return { ...result, status: response.status };
  } finally {
    if (tab && typeof tab.id === "number") {
      await closeTab(tab.id);
    }
  }
}

async function runAllTests() {
  runButton.disabled = true;
  results.replaceChildren();

  try {
    await window.localizationReady;
    const response = await sendRuntimeMessage({ type: "SEDM_GET_SETTINGS" });
    const catalogResponse = await fetch(chrome.runtime.getURL("tests/sites.json"));
    if (!catalogResponse.ok) {
      throw new Error(window.localize("runnerCatalogFailed"));
    }
    const catalog = await catalogResponse.json();
    let passed = 0;

    for (let index = 0; index < catalog.sites.length; index += 1) {
      const test = catalog.sites[index];
      summary.textContent = window.localize("runnerProgress", [
        index + 1,
        catalog.sites.length,
        window.localize(test.nameKey)
      ]);
      try {
        const result = await runOneTest(test, response.settings);
        renderResult(test, result);
        if (result.passed) {
          passed += 1;
        }
      } catch (error) {
        renderResult(test, {
          passed: false,
          detail: error.message
        });
      }
    }

    summary.textContent = window.localize("runnerCompleted", [passed, catalog.sites.length]);
  } catch (error) {
    summary.textContent = window.localize("runnerFailed", error.message);
  } finally {
    runButton.disabled = false;
  }
}

runButton.addEventListener("click", () => {
  void runAllTests();
});
