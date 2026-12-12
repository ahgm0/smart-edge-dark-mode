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
        reject(new Error(response && response.error ? response.error : "Không nhận được phản hồi từ extension."));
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
        reject(new Error("Không thể kết nối content script trên tab kiểm thử."));
        return;
      }
      if (!response || !response.ok) {
        reject(new Error(response && response.error ? response.error : "Content script không trả trạng thái."));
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
    const timeout = setTimeout(
      () => finish(new Error("Trang tải quá thời gian chờ.")),
      TAB_LOAD_TIMEOUT_MS
    );

    chrome.tabs.onUpdated.addListener(onUpdated);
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
        ? "Bộ nhận diện cho rằng trang sáng là native dark."
        : status.applied
          ? "Trang sáng được áp dụng dark mode như mong đợi."
          : "Trang sáng không được áp dụng dark mode."
    };
  }

  if (test.expected === "native-dark") {
    return {
      passed: status.nativeDark === true && status.skipped === true && status.applied === false,
      detail: status.nativeDark
        ? "Trang được nhận diện dark mode và extension bỏ qua."
        : "Không thấy native dark; hãy kiểm tra dark theme đã được bật trong chính website chưa."
    };
  }

  return {
    passed: status.nativeDark === false
      && status.applied === true
      && status.protectedRegions > 0,
    detail: status.protectedRegions > 0
      ? `Nền sáng được làm tối; giữ nguyên ${status.protectedRegions} vùng có màu/nền tối.`
      : "Không tìm thấy vùng màu hoặc nền tối cần bảo toàn."
  };
}

function renderResult(test, result) {
  const card = document.createElement("article");
  card.className = `result ${result.passed ? "pass" : "fail"}`;

  const top = document.createElement("div");
  top.className = "result-top";
  const title = document.createElement("strong");
  title.textContent = test.name;
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = result.passed ? "PASS" : "FAIL";
  top.append(title, badge);

  const group = document.createElement("p");
  group.textContent = `${test.group} · ${result.detail}`;
  const setup = document.createElement("p");
  setup.textContent = `Thiết lập: ${test.setup}`;
  const link = document.createElement("a");
  link.href = test.url;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.textContent = test.url;

  card.append(top, group, setup, link);
  results.append(card);
}

async function runOneTest(test, baseSettings) {
  let tab;
  try {
    tab = await createBackgroundTab(test.url);
    await waitForTab(tab.id);
    const hostname = new URL(test.url).hostname;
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
    const response = await sendRuntimeMessage({ type: "SEDM_GET_SETTINGS" });
    const catalogResponse = await fetch(chrome.runtime.getURL("tests/sites.json"));
    if (!catalogResponse.ok) {
      throw new Error("Không tải được danh sách website kiểm thử.");
    }
    const catalog = await catalogResponse.json();
    let passed = 0;

    for (let index = 0; index < catalog.sites.length; index += 1) {
      const test = catalog.sites[index];
      summary.textContent = `Đang kiểm tra ${index + 1}/${catalog.sites.length}: ${test.name}`;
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

    summary.textContent = `Hoàn tất: ${passed}/${catalog.sites.length} bài kiểm tra đạt.`;
  } catch (error) {
    summary.textContent = `Không thể chạy kiểm thử: ${error.message}`;
  } finally {
    runButton.disabled = false;
  }
}

runButton.addEventListener("click", () => {
  void runAllTests();
});
