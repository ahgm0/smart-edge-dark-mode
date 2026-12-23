(() => {
  const DEFAULT_SETTINGS = Object.freeze({
    mode: "auto",
    autoStrategy: "system",
    scheduleStart: "18:00",
    scheduleEnd: "06:00"
  });

  const UPDATE_NOTICE_CLOSE_MS = 30000;

  function isValidTime(value) {
    return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  function normalizeSettings(value) {
    const source = value && typeof value === "object" ? value : {};
    const overrides = {};

    if (source.overrides && typeof source.overrides === "object") {
      for (const [hostname, override] of Object.entries(source.overrides)) {
        if (!hostname || !override || typeof override !== "object") {
          continue;
        }

        const clean = {};
        if (typeof override.enabled === "boolean") {
          clean.enabled = override.enabled;
        }
        if (typeof override.forceDark === "boolean") {
          clean.forceDark = override.forceDark;
        }
        if (Object.keys(clean).length > 0) {
          overrides[hostname] = clean;
        }
      }
    }

    return {
      mode: source.mode === "manual" ? "manual" : "auto",
      autoStrategy: source.autoStrategy === "schedule" ? "schedule" : "system",
      scheduleStart: isValidTime(source.scheduleStart)
        ? source.scheduleStart
        : DEFAULT_SETTINGS.scheduleStart,
      scheduleEnd: isValidTime(source.scheduleEnd)
        ? source.scheduleEnd
        : DEFAULT_SETTINGS.scheduleEnd,
      overrides
    };
  }

  function getColorDetails(color) {
    const match = color && color.match(
      /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
    );
    if (!match) {
      return null;
    }

    const alphaText = match[4];
    const alpha = alphaText
      ? (alphaText.endsWith("%") ? Number(alphaText.slice(0, -1)) / 100 : Number(alphaText))
      : 1;
    const rgb = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (!Number.isFinite(alpha)
      || alpha <= 0
      || rgb.some(channel => !Number.isFinite(channel))) {
      return null;
    }

    const maximum = Math.max(...rgb);
    const minimum = Math.min(...rgb);
    const luminance = rgb
      .map(channel => {
        const normalized = channel / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : Math.pow((normalized + 0.055) / 1.055, 2.4);
      })
      .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);

    return {
      alpha,
      rgb,
      saturation: maximum === 0 ? 0 : (maximum - minimum) / maximum,
      brightness: maximum / 255,
      luminance
    };
  }

  function isDarkColor(color) {
    const details = getColorDetails(color);
    return Boolean(details && details.luminance < 0.18);
  }

  function getRepositoryPath(homepageUrl) {
    let url;
    try {
      url = new URL(homepageUrl);
    } catch {
      return null;
    }

    if (url.protocol !== "https:"
      || url.hostname !== "github.com"
      || url.username
      || url.password
      || url.port
      || url.search
      || url.hash) {
      return null;
    }

    const match = url.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/);
    return match ? `/${match[1]}/${match[2]}` : null;
  }

  function getReleaseApiUrl(homepageUrl) {
    const repositoryPath = getRepositoryPath(homepageUrl);
    if (!repositoryPath) {
      throw new Error("The extension homepage must identify a GitHub repository.");
    }
    return `https://api.github.com/repos${repositoryPath}/releases/latest`;
  }

  function isTrustedReleaseUrl(value, homepageUrl) {
    const repositoryPath = getRepositoryPath(homepageUrl);
    if (!repositoryPath) {
      return false;
    }

    let url;
    try {
      url = new URL(value);
    } catch {
      return false;
    }

    const tagPrefix = `${repositoryPath}/releases/tag/`;
    return url.protocol === "https:"
      && url.hostname === "github.com"
      && !url.username
      && !url.password
      && !url.port
      && !url.search
      && !url.hash
      && url.pathname.startsWith(tagPrefix)
      && url.pathname.length > tagPrefix.length;
  }

  globalThis.SmartEdgeDarkMode = Object.freeze({
    DEFAULT_SETTINGS,
    UPDATE_NOTICE_CLOSE_MS,
    isValidTime,
    normalizeSettings,
    getColorDetails,
    isDarkColor,
    getReleaseApiUrl,
    isTrustedReleaseUrl
  });
})();