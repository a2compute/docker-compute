/**
 * Shared pure utility functions used across the application.
 * No Vue reactivity - safe to import from any context.
 */

// --- Runtime config & host resolution ---

let _runtimeConfig = {
  apiUrl: null,
  uiUrl: null,
};

/**
 * Normalizes a configured URL string by trimming whitespace and removing trailing slashes
 * without appending any port or altering its path.
 *
 * @param {string|null|undefined} value - Raw URL value.
 * @returns {string|null} Normalized URL string, or `null` if empty.
 */
function normalizeConfiguredUrl(value) {
  const trimmed = String(value ?? "").trim();
  return trimmed ? trimmed.replace(/\/+$/, "") : null;
}

/**
 * Updates the in-memory runtime configuration used by `resolveApiBase()` and `resolveUiBase()`.
 * Typically populated at startup from `/a2compute-config.json` (backed by `~/.a2compute/config.json`).
 *
 * @param {{ apiUrl?: string|null, uiUrl?: string|null } | null | undefined} cfg - Runtime URL overrides.
 * @returns {{ apiUrl: string|null, uiUrl: string|null }} Updated runtime config snapshot.
 */
export function setRuntimeConfig(cfg) {
  _runtimeConfig = {
    apiUrl: normalizeConfiguredUrl(cfg?.apiUrl),
    uiUrl: normalizeConfiguredUrl(cfg?.uiUrl),
  };
  return { ..._runtimeConfig };
}

/**
 * Returns the current in-memory runtime configuration snapshot.
 *
 * @returns {{ apiUrl: string|null, uiUrl: string|null }} Runtime config snapshot.
 */
export function getRuntimeConfig() {
  return { ..._runtimeConfig };
}

/**
 * Loads `/a2compute-config.json` from the UI server (live-backed by `A2COMPUTE_API_URL`,
 * `A2COMPUTE_UI_URL`, and `~/.a2compute/config.json`) before mounting the app.
 * Silently falls back to build-time env / localhost defaults if unavailable.
 *
 * @returns {Promise<{ apiUrl: string|null, uiUrl: string|null }>} Loaded runtime config snapshot.
 */
export async function loadRuntimeConfig() {
  if (typeof window === "undefined" || typeof fetch !== "function") {
    return getRuntimeConfig();
  }
  try {
    const res = await fetch("/a2compute-config.json", { cache: "no-store" });
    if (res.ok) {
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await res.json();
        return setRuntimeConfig(data);
      }
    }
  } catch {
    // Ignore network/parse errors and fall back to env or localhost defaults
  }
  return getRuntimeConfig();
}

/**
 * Returns a usable hostname for API and WebSocket calls.
 * Falls back to the browser's current hostname, then `"localhost"` in non-browser environments.
 *
 * @param {string|null|undefined} hostname - Explicit hostname, or null/undefined to auto-detect.
 * @returns {string} Resolved hostname string.
 * @example
 * ```js
 * const host = resolveHost(null); // e.g. "localhost"
 * ```
 */
export function resolveHost(hostname) {
  return (
    hostname ||
    (typeof window !== "undefined" ? window.location.hostname : "localhost")
  );
}

/**
 * Returns the full API base URL without a trailing slash.
 * Priority: runtime `/a2compute-config.json` (`a2compute config --url` / `A2COMPUTE_API_URL`),
 * then build-time `A2COMPUTE_API_URL` env var, then default `http://<hostname>:3813`.
 * Never appends a port when an explicit URL is configured.
 *
 * @param {string|null|undefined} hostname - Explicit hostname, or null/undefined to auto-detect.
 * @returns {string} Full HTTP(S) base URL without a trailing slash.
 * @example
 * ```js
 * const apiBase = resolveApiBase(null); // e.g. "http://localhost:3813"
 * ```
 */
export function resolveApiBase(hostname) {
  if (_runtimeConfig.apiUrl) return _runtimeConfig.apiUrl;
  const envUrl = normalizeConfiguredUrl(import.meta.env?.A2COMPUTE_API_URL);
  if (envUrl) return envUrl;
  return `http://${resolveHost(hostname)}:3813`;
}

/**
 * Returns the configured web dashboard UI base URL without a trailing slash.
 * Priority: runtime `/a2compute-config.json` (`a2compute config --ui-url` / `A2COMPUTE_UI_URL`),
 * then build-time `A2COMPUTE_UI_URL` env var, then current browser origin, then `http://localhost:3737`.
 * Never appends `:3737` when an explicit URL is configured.
 *
 * @returns {string} Full HTTP(S) UI base URL without a trailing slash.
 */
export function resolveUiBase() {
  if (_runtimeConfig.uiUrl) return _runtimeConfig.uiUrl;
  const envUrl = normalizeConfiguredUrl(import.meta.env?.A2COMPUTE_UI_URL);
  if (envUrl) return envUrl;
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return "http://localhost:3737";
}

/**
 * Returns the WebSocket base URL derived from the API base URL.
 * Converts `http` to `ws` and `https` to `wss`.
 *
 * @param {string|null|undefined} hostname - Explicit hostname, or null/undefined to auto-detect.
 * @returns {string} Full WS(S) base URL without a trailing slash.
 * @example
 * ```js
 * const wsBase = resolveWsBase("10.0.0.5"); // "ws://10.0.0.5:3813"
 * ```
 */
export function resolveWsBase(hostname) {
  return resolveApiBase(hostname).replace(/^http/, "ws");
}

/**
 * Resolves a stored `UserAccount.avatarUrl` (filename such as `alice-20261217150500-4821.jpg`,
 * `/uploads/avatar/...` path, external URL, or base64 data URL) into a browser-loadable URL.
 *
 * @param {string|null|undefined} avatarUrl - Raw avatar filename, relative path, or URL.
 * @param {string|null|undefined} [hostname=null] - Explicit API hostname, or null to auto-detect.
 * @returns {string|null} Loadable image URL, or `null` if no valid avatar string was provided.
 * @example
 * ```js
 * const src = resolveAvatarUrl("alice-avatar.jpg");
 * ```
 */
export function resolveAvatarUrl(avatarUrl, hostname = null) {
  if (!avatarUrl || typeof avatarUrl !== "string") return null;
  const trimmed = avatarUrl.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("data:") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://")
  ) {
    return trimmed;
  }
  const base = resolveApiBase(hostname);
  if (trimmed.startsWith("/uploads/")) return `${base}${trimmed}`;
  return `${base}/uploads/avatar/${encodeURIComponent(trimmed)}`;
}

/**
 * Returns a Promise that resolves after a given number of seconds.
 * Useful for polling loops or introducing artificial delays.
 *
 * @param {number} [sec=3] - Duration to wait in seconds.
 * @returns {Promise<void>} Resolves once the timeout elapses.
 * @example
 * ```js
 * await wait(1.5);
 * ```
 */
export async function wait(sec = 3) {
  return new Promise((resolve) => setTimeout(resolve, sec * 1000));
}

// --- Workspace helpers ---

const WORKSPACE_NAME_SUGGESTIONS = [
  "witty-lotus",
  "sharp-spark",
  "cosmic-orbit",
  "bold-falcon",
  "swift-aurora",
  "bright-pulse",
  "silent-stream",
  "hyper-horizon",
];

/**
 * Returns a random human-readable workspace name from a fixed suggestion list.
 *
 * @returns {string} Randomly selected hyphenated workspace name.
 * @example
 * ```js
 * const placeholder = getRandomWorkspaceName(); // e.g. "cosmic-orbit"
 * ```
 */
export function getRandomWorkspaceName() {
  return WORKSPACE_NAME_SUGGESTIONS[
    Math.floor(Math.random() * WORKSPACE_NAME_SUGGESTIONS.length)
  ];
}

// --- File helpers ---

/**
 * Reads an image file as a base64 data URL.
 * Rejects if the file exceeds `maxBytes` (default 5 MB).
 *
 * @param {File} file - Browser `File` object selected by the user.
 * @param {number} [maxBytes=5242880] - Maximum permitted file size in bytes.
 * @returns {Promise<string|null>} Base64-encoded data URL string representing the image.
 * @example
 * ```js
 * const dataUrl = await readImageFile(inputEl.files[0]);
 * ```
 */
export function readImageFile(file, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    if (file.size > maxBytes) {
      reject(new Error("File size exceeds 5MB limit."));
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target?.result || null);
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

// --- Analytics formatting, palettes & aggregation ---

/**
 * Shared color palettes used across analytics visualizations.
 */
export const ANALYTICS_PALETTES = {
  categorical: ["#4ade80", "#a78bfa", "#facc15", "#fb7185", "#60a5fa", "#34d399"],
  agent: ["#6366f1", "#8b5cf6", "#3b82f6", "#06b6d4", "#10b981", "#f59e0b", "#f97316", "#ef4444"],
  cloud: [
    "#818cf8",
    "#a78bfa",
    "#60a5fa",
    "#34d399",
    "#fbbf24",
    "#f97316",
    "#f472b6",
    "#38bdf8",
    "#a3e635",
    "#e879f9",
    "#4ade80",
    "#fb923c",
  ],
};

/**
 * Default stop words excluded from command token frequency analysis.
 */
export const COMMAND_STOP_WORDS = new Set([
  "the", "and", "for", "not", "are", "with", "this", "that", "from", "you",
  "was", "has", "but", "have", "its", "been", "one", "all", "can", "had",
  "get", "use", "set", "run", "new", "let", "var", "log", "err", "true",
  "false", "null", "none", "exit", "else", "then", "sudo", "bash", "echo",
  "node", "python", "pip", "apt", "yum", "brew", "cat", "grep", "sed",
  "awk", "find", "mkdir", "touch", "chmod", "chown", "kill", "ping", "curl",
  "wget",
]);

/**
 * Computes a deterministic non-negative integer hash for a string.
 *
 * @param {string} str - Input string to hash.
 * @returns {number} Non-negative 28-bit integer hash value.
 * @example
 * ```js
 * const idHash = hashString("agent-alpha");
 * ```
 */
export function hashString(str) {
  const input = String(str || "");
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) & 0xfffffff;
  }
  return h;
}

/**
 * Deterministically picks a color from a palette using a string key.
 *
 * @param {string} key - Identifier used to select a consistent palette entry.
 * @param {string[]} [palette=ANALYTICS_PALETTES.cloud] - Array of CSS color strings to select from.
 * @returns {string} Selected hex or CSS color string.
 * @example
 * ```js
 * const color = pickPaletteColor("bash", ANALYTICS_PALETTES.categorical);
 * ```
 */
export function pickPaletteColor(key, palette = ANALYTICS_PALETTES.cloud) {
  if (!palette.length) return "#818cf8";
  return palette[hashString(key) % palette.length];
}

/**
 * Generates an ordered monochrome HSL color scale shaded from deepest/thickest to lightest.
 *
 * @param {number} count - Number of shades to generate.
 * @param {object} [opts={}] - HSL scale customization options.
 * @param {number} [opts.hue=262] - Base HSL hue angle (0–360).
 * @param {number} [opts.saturation=84] - Saturation percentage (0–100).
 * @param {number} [opts.startLightness=52] - Starting lightness percentage for the first shade.
 * @param {number} [opts.endLightness=84] - Ending lightness percentage for the last shade.
 * @returns {string[]} Array of `hsl(...)` CSS color strings.
 * @example
 * ```js
 * const shades = generateMonochromeShades(4, { hue: 220 });
 * ```
 */
export function generateMonochromeShades(
  count,
  { hue = 262, saturation = 84, startLightness = 52, endLightness = 84 } = {},
) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n === 0) return [];
  if (n === 1) return [`hsl(${hue}, ${saturation}%, ${startLightness}%)`];

  return Array.from({ length: n }, (_, idx) => {
    const t = idx / (n - 1);
    const lightness = Math.round(startLightness + t * (endLightness - startLightness));
    return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
  });
}

/**
 * Formats an integer with locale grouping (e.g. `3184` -> `"3,184"`).
 *
 * @param {number} value - Numeric value to round and format.
 * @returns {string} Locale-formatted integer string, or `"0"` if non-finite.
 * @example
 * ```js
 * formatCount(3184); // "3,184"
 * ```
 */
export function formatCount(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n).toLocaleString() : "0";
}

/**
 * Formats a numeric value using compact notation when large (e.g. `84210` -> `"84.2K"`).
 *
 * @param {number} value - Numeric value to format.
 * @returns {string} Compact formatted string (`M`, `K`, or locale-grouped integer).
 * @example
 * ```js
 * formatCompactNumber(84210); // "84.2K"
 * ```
 */
export function formatCompactNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return Math.round(n).toLocaleString();
}

/**
 * Formats a percentage rounded to the requested decimal places.
 *
 * @param {number} value - Percentage value (e.g. `98.46`).
 * @param {number} [decimals=1] - Number of decimal places to preserve.
 * @returns {string} Formatted percentage string with `%` suffix.
 * @example
 * ```js
 * formatPercent(98.46, 1); // "98.5%"
 * ```
 */
export function formatPercent(value, decimals = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0%";
  const factor = 10 ** decimals;
  const rounded = Math.round(n * factor) / factor;
  return `${rounded}%`;
}

/**
 * Formats a period-over-period delta into a badge descriptor with arrow, direction, and semantic tone.
 *
 * @param {number|null|undefined} delta - Numeric change between periods.
 * @param {object} [opts={}] - Badge formatting options.
 * @param {string} [opts.suffix="%"] - Unit suffix appended to the delta number.
 * @param {boolean} [opts.invertTone=false] - When `true`, upward deltas are styled negative (e.g. failure rates).
 * @returns {{ text: string, direction: "up"|"down"|"flat", tone: "positive"|"negative"|"neutral" }|null} Badge descriptor, or `null` when delta is unavailable.
 * @example
 * ```js
 * const badge = formatDeltaBadge(12.4, { suffix: "%" });
 * // { text: "▲ 12.4%", direction: "up", tone: "positive" }
 * ```
 */
export function formatDeltaBadge(delta, { suffix = "%", invertTone = false } = {}) {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return null;
  const rounded = Math.round(Math.abs(delta) * 10) / 10;
  if (rounded === 0) {
    return { text: `0${suffix}`, direction: "flat", tone: "neutral" };
  }
  const isUp = delta > 0;
  const arrow = isUp ? "▲" : "▼";
  const tone = invertTone
    ? isUp ? "negative" : "positive"
    : isUp ? "positive" : "negative";
  return {
    text: `${arrow} ${rounded}${suffix}`,
    direction: isUp ? "up" : "down",
    tone,
  };
}

/**
 * Tokenizes a command string into normalized, meaningful lowercase keywords,
 * stripping flags, punctuation, pure digits, and stop words.
 *
 * @param {string} command - Raw shell or agent command string.
 * @param {object} [opts={}] - Tokenization filter options.
 * @param {Set<string>} [opts.stopWords=COMMAND_STOP_WORDS] - Set of lowercase tokens to exclude.
 * @param {number} [opts.minLength=3] - Minimum token character length to retain.
 * @returns {string[]} Filtered array of normalized command tokens.
 * @example
 * ```js
 * tokenizeCommand("docker compose up --build"); // ["docker", "compose", "build"]
 * ```
 */
export function tokenizeCommand(command, { stopWords = COMMAND_STOP_WORDS, minLength = 3 } = {}) {
  if (!command || typeof command !== "string") return [];
  return command
    .split(/[\s|;&<>'"()[\]{},=\\/\r\n:@!?+*]+/)
    .map((t) => t.replace(/^-+/, "").toLowerCase().trim())
    .filter((t) => t.length >= minLength && !stopWords.has(t) && !/^\d+$/.test(t));
}

/**
 * Reusable analytics aggregator for container activity history records.
 * Computes KPIs, period comparisons, execution funnels, breakdowns,
 * segmented shares, daily series, and command token frequencies.
 *
 * @example
 * ```js
 * const aggregator = new AnalyticsAggregator(activityRecords, { windowDays: 30 });
 * const summary = aggregator.getSummary();
 * const funnel = aggregator.getExecutionFunnel();
 * ```
 */
export class AnalyticsAggregator {
  /**
   * Creates an AnalyticsAggregator over an array of activity history records.
   *
   * @param {Array<object>} [records=[]] - Container activity log records.
   * @param {object} [options={}] - Aggregation configuration options.
   * @param {number} [options.windowDays=30] - Lookback window length in days for period comparisons and series.
   * @param {Set<string>} [options.stopWords=COMMAND_STOP_WORDS] - Stop words excluded from command token extraction.
   */
  constructor(records = [], options = {}) {
    this.records = Array.isArray(records) ? records : [];
    this.windowDays = options.windowDays ?? 30;
    this.stopWords = options.stopWords ?? COMMAND_STOP_WORDS;
  }

  /**
   * Returns `true` if an activity record represents a successful exit (`exit_code` is `0`, `null`, or `undefined`).
   *
   * @param {object} record - Single container activity record.
   * @returns {boolean} `true` when the record did not exit with a non-zero error code.
   */
  static isRecordSuccess(record) {
    return record?.exit_code === 0 || record?.exit_code === null || record?.exit_code === undefined;
  }

  /**
   * Computes high-level summary metrics, top dimensions, and period-over-period deltas
   * comparing the recent half of `windowDays` against the prior half.
   *
   * @returns {{ total: number, successCount: number, failureCount: number, successRate: number, failureRate: number, uniqueAgents: string[], activeDays: number, avgPerActiveDay: number, avgPerAgent: number, topType: object|null, topAgent: object|null, periodDeltaPct: number|null, failureDeltaPp: number|null, recentSharePct: number }} Aggregated KPI summary object.
   */
  getSummary() {
    const total = this.records.length;
    if (total === 0) {
      return {
        total: 0,
        successCount: 0,
        failureCount: 0,
        successRate: 100,
        failureRate: 0,
        uniqueAgents: [],
        activeDays: 0,
        avgPerActiveDay: 0,
        avgPerAgent: 0,
        topType: null,
        topAgent: null,
        periodDeltaPct: null,
        failureDeltaPp: null,
        recentSharePct: 100,
      };
    }

    let successCount = 0;
    const agents = new Set();
    const days = new Set();

    for (const r of this.records) {
      if (AnalyticsAggregator.isRecordSuccess(r)) successCount++;
      agents.add(r.agent || "unknown");
      if (r.timestamp) days.add(r.timestamp.slice(0, 10));
    }

    const failureCount = total - successCount;
    const successRate = Math.round((successCount / total) * 1000) / 10;
    const failureRate = Math.round((failureCount / total) * 1000) / 10;
    const uniqueAgents = [...agents];
    const activeDays = Math.max(1, days.size);
    const avgPerActiveDay = Math.round((total / activeDays) * 10) / 10;
    const avgPerAgent = Math.round((total / Math.max(1, uniqueAgents.length)) * 10) / 10;

    const byType = this.getBreakdownBy("activity_type", { limit: 1 });
    const byAgent = this.getBreakdownBy("agent", { limit: 1 });

    // Split records into recent half vs prior half of windowDays when timestamps exist
    const now = Date.now();
    const halfMs = (this.windowDays / 2) * 86_400_000;
    const fullMs = this.windowDays * 86_400_000;
    let recentCount = 0;
    let priorCount = 0;
    let recentFail = 0;
    let priorFail = 0;

    for (const r of this.records) {
      if (!r.timestamp) continue;
      const age = now - new Date(r.timestamp).getTime();
      if (Number.isNaN(age)) continue;
      const failed = !AnalyticsAggregator.isRecordSuccess(r);
      if (age <= halfMs) {
        recentCount++;
        if (failed) recentFail++;
      } else if (age <= fullMs) {
        priorCount++;
        if (failed) priorFail++;
      }
    }

    const periodDeltaPct =
      priorCount > 0 ? ((recentCount - priorCount) / priorCount) * 100 : null;
    const failureDeltaPp =
      priorCount > 0 && recentCount > 0
        ? (recentFail / recentCount) * 100 - (priorFail / priorCount) * 100
        : null;

    return {
      total,
      successCount,
      failureCount,
      successRate,
      failureRate,
      uniqueAgents,
      activeDays,
      avgPerActiveDay,
      avgPerAgent,
      topType: byType[0] ?? null,
      topAgent: byAgent[0] ?? null,
      periodDeltaPct,
      failureDeltaPp,
      recentSharePct: Math.round((recentCount / total) * 100),
    };
  }

  /**
   * Groups records by a field (e.g. `"activity_type"` or `"agent"`) sorted descending by volume.
   *
   * @param {string} field - Record property name to group by.
   * @param {object} [opts={}] - Breakdown options.
   * @param {number} [opts.limit=5] - Maximum number of top groups to return.
   * @param {string} [opts.fallback="unknown"] - Label used when the field is missing or falsy.
   * @returns {Array<{ key: string, count: number, successCount: number, failureCount: number, sharePct: number, relativePct: number, successRate: number }>} Sorted breakdown rows.
   */
  getBreakdownBy(field, { limit = 5, fallback = "unknown" } = {}) {
    const map = new Map();
    for (const r of this.records) {
      const key = r[field] || fallback;
      let entry = map.get(key);
      if (!entry) {
        entry = { key, count: 0, successCount: 0, failureCount: 0 };
        map.set(key, entry);
      }
      entry.count++;
      if (AnalyticsAggregator.isRecordSuccess(r)) entry.successCount++;
      else entry.failureCount++;
    }

    const total = Math.max(1, this.records.length);
    const sorted = [...map.values()].sort((a, b) => b.count - a.count);
    const maxCount = Math.max(1, sorted[0]?.count ?? 1);

    return sorted.slice(0, limit).map((item) => ({
      ...item,
      sharePct: Math.round((item.count / total) * 1000) / 10,
      relativePct: Math.round((item.count / maxCount) * 100),
      successRate: Math.round((item.successCount / Math.max(1, item.count)) * 100),
    }));
  }

  /**
   * Builds normalized segmented bar items from a grouped field, collapsing tail items into `"Other"`.
   *
   * @param {string} field - Record property name to segment by.
   * @param {object} [opts={}] - Segmentation options.
   * @param {number} [opts.maxSegments=4] - Maximum total segments including `"Other"`.
   * @param {string[]} [opts.palette=ANALYTICS_PALETTES.categorical] - Color palette applied sequentially to segments.
   * @param {string} [opts.fallback="unknown"] - Fallback label when the field is missing.
   * @returns {Array<{ label: string, count: number, pct: number, color: string }>} Normalized segments summing to 100%.
   */
  getSegmentedShare(field, { maxSegments = 4, palette = ANALYTICS_PALETTES.categorical, fallback = "unknown" } = {}) {
    const all = this.getBreakdownBy(field, { limit: 100, fallback });
    if (!all.length) return [];

    const total = Math.max(1, this.records.length);
    const top = all.slice(0, maxSegments - (all.length > maxSegments ? 1 : 0));
    const tail = all.slice(top.length);
    const segments = top.map((item, idx) => ({
      label: item.key,
      count: item.count,
      pct: Math.round((item.count / total) * 100),
      color: palette[idx % palette.length],
    }));

    if (tail.length > 0) {
      const otherCount = tail.reduce((sum, item) => sum + item.count, 0);
      segments.push({
        label: "Other",
        count: otherCount,
        pct: Math.max(1, Math.round((otherCount / total) * 100)),
        color: palette[segments.length % palette.length],
      });
    }

    // Ensure displayed percentages sum cleanly to 100%
    const sum = segments.reduce((s, seg) => s + seg.pct, 0);
    if (segments.length > 0 && sum !== 100) {
      segments[0].pct = Math.max(0, segments[0].pct + (100 - sum));
    }

    return segments;
  }

  /**
   * Builds a strictly monotonic 4-stage execution funnel from logged activity records.
   * Stages: `all_activities` -> `command_exec` -> `exit_zero` -> `output_captured`.
   *
   * @returns {{ stages: Array<{ key: string, label: string, count: number, pctOfTotal: number, dropPct: number|null }>, biggestDrop: { from: string, to: string, dropPct: number }|null }} Funnel stages and largest stage-to-stage drop-off.
   */
  getExecutionFunnel() {
    const total = this.records.length;
    if (total === 0) return { stages: [], biggestDrop: null };

    const withCommand = this.records.filter(
      (r) => typeof r.command === "string" && r.command.trim().length > 0,
    );
    const succeededCmds = withCommand.filter((r) => AnalyticsAggregator.isRecordSuccess(r));
    const withOutput = succeededCmds.filter(
      (r) => typeof r.output === "string" && r.output.trim().length > 0,
    );

    const rawStages = [
      { key: "all_activities", label: "all_activities", count: total },
      { key: "command_exec", label: "command_exec", count: withCommand.length },
      { key: "exit_zero", label: "exit_zero", count: succeededCmds.length },
      { key: "output_captured", label: "output_captured", count: withOutput.length },
    ];

    let biggestDrop = null;
    const stages = rawStages.map((stage, idx) => {
      const pctOfTotal = Math.round((stage.count / total) * 100);
      let dropPct = null;
      if (idx > 0 && rawStages[idx - 1].count > 0) {
        const prev = rawStages[idx - 1].count;
        dropPct = Math.round(((prev - stage.count) / prev) * 100);
        if (dropPct > 0 && (!biggestDrop || dropPct > biggestDrop.dropPct)) {
          biggestDrop = {
            from: rawStages[idx - 1].label,
            to: stage.label,
            dropPct,
          };
        }
      }
      return {
        ...stage,
        pctOfTotal,
        dropPct,
      };
    });

    return { stages, biggestDrop };
  }

  /**
   * Returns a chronological daily activity series over the last `days` days.
   *
   * @param {number} [days=this.windowDays] - Number of trailing calendar days to include.
   * @param {boolean} [trimLeadingEmpty=true] - Whether to trim leading zero-count days before the first activity.
   * @returns {Array<{ date: string, shortDate: string, count: number, successCount: number, failureCount: number }>} Chronological daily buckets.
   */
  getDailySeries(days = this.windowDays, trimLeadingEmpty = true) {
    const counts = new Map();
    for (const r of this.records) {
      if (!r.timestamp) continue;
      const day = r.timestamp.slice(0, 10);
      let entry = counts.get(day);
      if (!entry) {
        entry = { count: 0, successCount: 0, failureCount: 0 };
        counts.set(day, entry);
      }
      entry.count++;
      if (AnalyticsAggregator.isRecordSuccess(r)) entry.successCount++;
      else entry.failureCount++;
    }

    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const mo = d.getMonth() + 1;
      const dy = d.getDate();
      const entry = counts.get(key) || { count: 0, successCount: 0, failureCount: 0 };
      series.push({
        date: key,
        shortDate: i % 5 === 0 ? `${mo}/${dy}` : "",
        ...entry,
      });
    }

    if (!trimLeadingEmpty) return series;
    const firstNonZero = series.findIndex((d) => d.count > 0);
    return firstNonZero >= 0 ? series.slice(Math.max(0, firstNonZero - 1)) : [];
  }

  /**
   * Returns fixed-length bar buckets for KPI mini bar charts.
   * Always returns `bucketCount` items with normalized height percentages.
   *
   * @param {number} [bucketCount=12] - Number of trailing daily buckets to return.
   * @returns {Array<{ label: string, count: number, heightPct: number }>} Mini bar chart bucket descriptors.
   */
  getMiniBarBuckets(bucketCount = 12) {
    const series = this.getDailySeries(bucketCount, false);
    const maxCount = Math.max(1, ...series.map((d) => d.count));
    return series.map((d) => ({
      label: d.date,
      count: d.count,
      heightPct: d.count > 0 ? Math.max(14, Math.round((d.count / maxCount) * 100)) : 8,
    }));
  }

  /**
   * Extracts top command tokens with counts, success rates, and share percentages.
   *
   * @param {object} [opts={}] - Token extraction options.
   * @param {number} [opts.limit=80] - Maximum number of top tokens to return.
   * @param {number} [opts.minLength=3] - Minimum character length for included tokens.
   * @returns {{ tokens: Array<{ word: string, count: number, successCount: number, successRate: number, sharePct: number }>, totalCommandRecords: number, topSharePct: number }} Top tokens ranked by frequency and overall command coverage.
   */
  getTopTokens({ limit = 80, minLength = 3 } = {}) {
    const freq = new Map();
    let totalCommandRecords = 0;

    for (const r of this.records) {
      const tokens = tokenizeCommand(r.command, { stopWords: this.stopWords, minLength });
      if (!tokens.length) continue;
      totalCommandRecords++;
      const ok = AnalyticsAggregator.isRecordSuccess(r);
      const seenInRecord = new Set();

      for (const word of tokens) {
        let entry = freq.get(word);
        if (!entry) {
          entry = { word, count: 0, recordHits: 0, successCount: 0 };
          freq.set(word, entry);
        }
        entry.count++;
        if (!seenInRecord.has(word)) {
          seenInRecord.add(word);
          entry.recordHits++;
          if (ok) entry.successCount++;
        }
      }
    }

    const totalMentions = Math.max(
      1,
      [...freq.values()].reduce((sum, item) => sum + item.count, 0),
    );
    const sorted = [...freq.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, limit)
      .map((item) => ({
        word: item.word,
        count: item.count,
        successCount: item.successCount,
        successRate: Math.round((item.successCount / Math.max(1, item.recordHits)) * 100),
        sharePct: Math.round((item.count / totalMentions) * 1000) / 10,
      }));

    const topSharePct = Math.round(
      sorted.reduce((sum, item) => sum + item.sharePct, 0),
    );

    return { tokens: sorted, totalCommandRecords, topSharePct };
  }
}
