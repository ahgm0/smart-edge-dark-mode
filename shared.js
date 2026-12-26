(() => {
  const DEFAULT_SETTINGS = Object.freeze({
    mode: "auto",
    autoStrategy: "system",
    scheduleStart: "18:00",
    scheduleEnd: "06:00"
  });

  const UPDATE_NOTICE_CLOSE_MS = 60000;
  const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
  const RGB_PATTERN = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i;
  const HEX_COLOR_PATTERN = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  const GRADIENT_PATTERN = /(?:repeating-)?(?:linear|radial|conic)-gradient\(/i;
  const URL_TOKEN_PATTERN = /url\((?:"[^"]*"|'[^']*'|[^)]*)\)/gi;
  const COLOR_TOKEN_PATTERN = /rgba?\([^)]+\)|#[0-9a-f]{3,8}\b/gi;
  const REPO_PATH_PATTERN = /^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/;
  const BLOCKED_OVERRIDE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
  const MAX_COLOR_CACHE_SIZE = 512;
  const colorDetailsCache = new Map();

  function isValidTime(value) {
    return typeof value === "string" && TIME_PATTERN.test(value);
  }

  function normalizeSettings(value) {
    const source = value && typeof value === "object" ? value : {};
    const overrides = {};

    if (source.overrides && typeof source.overrides === "object") {
      for (const [hostname, override] of Object.entries(source.overrides)) {
        if (!hostname
          || BLOCKED_OVERRIDE_KEYS.has(hostname)
          || !override
          || typeof override !== "object") {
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
      mode: source.mode === "manual" || source.mode === "always" ? source.mode : "auto",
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

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function linearizeChannel(channel) {
    const normalized = channel / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : Math.pow((normalized + 0.055) / 1.055, 2.4);
  }

  function parseRgbComponents(color) {
    const match = color.match(RGB_PATTERN);
    if (!match) {
      return null;
    }

    const alphaText = match[4];
    const alpha = alphaText
      ? (alphaText.endsWith("%") ? Number(alphaText.slice(0, -1)) / 100 : Number(alphaText))
      : 1;
    const r = Number(match[1]);
    const g = Number(match[2]);
    const b = Number(match[3]);
    if (!Number.isFinite(alpha)
      || !Number.isFinite(r)
      || !Number.isFinite(g)
      || !Number.isFinite(b)) {
      return null;
    }

    return {
      r: clamp(r, 0, 255),
      g: clamp(g, 0, 255),
      b: clamp(b, 0, 255),
      alpha: clamp(alpha, 0, 1)
    };
  }

  function buildColorDetails(r, g, b, alpha) {
    const maximum = Math.max(r, g, b);
    const minimum = Math.min(r, g, b);
    const luminance = 0.2126 * linearizeChannel(r)
      + 0.7152 * linearizeChannel(g)
      + 0.0722 * linearizeChannel(b);

    return Object.freeze({
      alpha,
      rgb: Object.freeze([r, g, b]),
      saturation: maximum === 0 ? 0 : (maximum - minimum) / maximum,
      brightness: maximum / 255,
      luminance
    });
  }

  function getColorDetails(color) {
    if (typeof color !== "string" || !color) {
      return null;
    }
    if (colorDetailsCache.has(color)) {
      return colorDetailsCache.get(color);
    }

    const components = parseRgbComponents(color);
    const details = components && components.alpha > 0
      ? buildColorDetails(components.r, components.g, components.b, components.alpha)
      : null;

    if (colorDetailsCache.size >= MAX_COLOR_CACHE_SIZE) {
      colorDetailsCache.delete(colorDetailsCache.keys().next().value);
    }
    colorDetailsCache.set(color, details);
    return details;
  }

  function parseColorToken(token) {
    if (typeof token !== "string" || !token) {
      return null;
    }
    const trimmed = token.trim();
    if (/^rgba?\(/i.test(trimmed)) {
      const components = parseRgbComponents(trimmed);
      if (!components) {
        return null;
      }
      if (components.alpha <= 0) {
        return Object.freeze({
          alpha: 0,
          rgb: Object.freeze([0, 0, 0]),
          saturation: 0,
          brightness: 0,
          luminance: 0
        });
      }
      return buildColorDetails(components.r, components.g, components.b, components.alpha);
    }

    const hexMatch = trimmed.match(HEX_COLOR_PATTERN);
    if (hexMatch) {
      let hex = hexMatch[1];
      if (hex.length === 3 || hex.length === 4) {
        let expanded = "";
        for (let index = 0; index < hex.length; index += 1) {
          expanded += hex[index] + hex[index];
        }
        hex = expanded;
      }
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (a <= 0) {
        return Object.freeze({
          alpha: 0,
          rgb: Object.freeze([r, g, b]),
          saturation: 0,
          brightness: 0,
          luminance: 0
        });
      }
      return buildColorDetails(r, g, b, a);
    }

    return null;
  }

  function getGradientColorStops(backgroundImage) {
    if (!backgroundImage || !GRADIENT_PATTERN.test(backgroundImage)) {
      return [];
    }
    const withoutUrls = backgroundImage.replace(URL_TOKEN_PATTERN, "");
    const tokens = withoutUrls.match(COLOR_TOKEN_PATTERN);
    if (!tokens) {
      return [];
    }
    const stops = [];
    for (let index = 0; index < tokens.length; index += 1) {
      const parsed = parseColorToken(tokens[index]);
      if (parsed) {
        stops.push(parsed);
      }
    }
    return stops;
  }

  function getGradientSummary(backgroundImage) {
    const stops = getGradientColorStops(backgroundImage);
    if (stops.length === 0) {
      return null;
    }
    const visibleStops = stops.filter(stop => stop.alpha > 0);
    if (visibleStops.length === 0) {
      return null;
    }
    const allSubstantial = stops.every(stop => stop.alpha >= 0.65);
    const isDark = allSubstantial && stops.every(stop => stop.luminance < 0.18);
    const isSaturated = allSubstantial && stops.every(stop => stop.saturation >= 0.42);
    const isLight = allSubstantial && stops.every(stop => stop.luminance >= 0.55);
    const isDarkOverlay = visibleStops.some(stop => stop.alpha >= 0.4 && stop.luminance < 0.18)
      && visibleStops.every(stop => stop.luminance < 0.25);

    return {
      stops,
      visibleStops,
      isDark,
      isSaturated,
      isLight,
      isDarkOverlay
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

    const match = url.pathname.match(REPO_PATH_PATTERN);
    if (!match || match[1] === "." || match[1] === ".." || match[2] === "." || match[2] === "..") {
      return null;
    }
    return `/${match[1]}/${match[2]}`;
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
    getGradientColorStops,
    getGradientSummary,
    isDarkColor,
    getReleaseApiUrl,
    isTrustedReleaseUrl
  });
})();