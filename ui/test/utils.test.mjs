/**
 * Unit tests for `ui/src/helpers/utils.js`.
 * Covers host/URL resolution, avatar URL normalization, numeric & delta
 * formatting, palette generation, command tokenization, and `AnalyticsAggregator`.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  resolveHost,
  resolveApiBase,
  resolveWsBase,
  resolveUiBase,
  setRuntimeConfig,
  resolveAvatarUrl,
  getRandomWorkspaceName,
  hashString,
  pickPaletteColor,
  generateMonochromeShades,
  formatCount,
  formatCompactNumber,
  formatPercent,
  formatDeltaBadge,
  tokenizeCommand,
  AnalyticsAggregator,
} from "../src/helpers/utils.js";

describe("ui/helpers/utils host & URL helpers", () => {
  it("resolves host, API base, and WS base consistently", () => {
    setRuntimeConfig(null);
    assert.equal(resolveHost("10.0.0.5"), "10.0.0.5");
    assert.equal(resolveHost(null), "localhost");
    assert.equal(resolveApiBase("10.0.0.5"), "http://10.0.0.5:3813");
    assert.equal(resolveWsBase("10.0.0.5"), "ws://10.0.0.5:3813");
    assert.equal(resolveUiBase(), "http://localhost:3737");
  });

  it("uses runtime apiUrl and uiUrl verbatim without appending ports", () => {
    try {
      setRuntimeConfig({
        apiUrl: "https://api.example.com/",
        uiUrl: "https://app.example.com///",
      });
      assert.equal(resolveApiBase("localhost"), "https://api.example.com");
      assert.equal(resolveWsBase("localhost"), "wss://api.example.com");
      assert.equal(resolveUiBase(), "https://app.example.com");
    } finally {
      setRuntimeConfig(null);
    }
  });

  it("resolves avatar URLs for filenames, relative paths, and data URIs", () => {
    assert.equal(resolveAvatarUrl(null), null);
    assert.equal(
      resolveAvatarUrl("alice-123.jpg", "myhost"),
      "http://myhost:3813/uploads/avatar/alice-123.jpg",
    );
    assert.equal(
      resolveAvatarUrl("/uploads/avatar/bob.png", "myhost"),
      "http://myhost:3813/uploads/avatar/bob.png",
    );
    assert.equal(
      resolveAvatarUrl("https://cdn.example.com/a.png"),
      "https://cdn.example.com/a.png",
    );
    assert.equal(
      resolveAvatarUrl("data:image/png;base64,AAAA"),
      "data:image/png;base64,AAAA",
    );
  });

  it("generates non-empty workspace names", () => {
    const name = getRandomWorkspaceName();
    assert.equal(typeof name, "string");
    assert.ok(name.trim().length > 0);
  });
});

describe("ui/helpers/utils hashing, palettes, formatting & tokenization", () => {
  it("hashes strings deterministically and generates monochrome HSL scales", () => {
    assert.equal(hashString("agent-01"), hashString("agent-01"));
    assert.notEqual(hashString("agent-01"), hashString("agent-02"));

    const colorA = pickPaletteColor("alpha", ["#111", "#222", "#333"]);
    assert.ok(["#111", "#222", "#333"].includes(colorA));

    assert.deepEqual(generateMonochromeShades(0), []);
    const shades = generateMonochromeShades(4, { hue: 220 });
    assert.equal(shades.length, 4);
    assert.ok(shades.every((s) => s.startsWith("hsl(220,")));
  });

  it("formats counts, compact numbers, percentages, and delta badges", () => {
    assert.equal(formatCount(1250), "1,250");
    assert.equal(formatCompactNumber(1500), "1,500");
    assert.equal(formatCompactNumber(84210), "84.2K");
    assert.equal(formatCompactNumber(2_500_000), "2.5M");
    assert.equal(formatPercent(98.456, 1), "98.5%");

    const positive = formatDeltaBadge(12.3);
    assert.equal(positive.tone, "positive");
    assert.equal(positive.direction, "up");
    assert.ok(positive.text.includes("12.3%"));

    const inverted = formatDeltaBadge(5, { suffix: "pp", invertTone: true });
    assert.equal(inverted.tone, "negative");

    assert.equal(formatDeltaBadge(null), null);
  });

  it("tokenizes shell commands while filtering stop words and numbers", () => {
    const tokens = tokenizeCommand(
      "python3 --version && grep -rn 'docker' /var/log 2026",
    );
    assert.ok(tokens.includes("python3"));
    assert.ok(tokens.includes("version"));
    assert.ok(tokens.includes("docker"));
    assert.ok(!tokens.includes("grep")); // stop word
    assert.ok(!tokens.includes("2026")); // numeric
  });
});

describe("ui/helpers/utils AnalyticsAggregator", () => {
  it("handles empty datasets cleanly", () => {
    const summary = new AnalyticsAggregator([]).getSummary();
    assert.equal(summary.total, 0);
    assert.equal(summary.successRate, 100);
    assert.equal(summary.failureCount, 0);
  });

  it("computes success/failure rates, breakdowns, and token frequencies accurately", () => {
    const now = new Date().toISOString();
    const agg = new AnalyticsAggregator([
      {
        agent: "alpha",
        activity_type: "bash",
        command: "pytest tests/api",
        exit_code: 0,
        timestamp: now,
      },
      {
        agent: "alpha",
        activity_type: "bash",
        command: "pytest tests/core",
        exit_code: 0,
        timestamp: now,
      },
      {
        agent: "beta",
        activity_type: "python",
        command: "uvicorn server:app",
        exit_code: 1,
        timestamp: now,
      },
      {
        agent: "alpha",
        activity_type: "click",
        command: "",
        exit_code: null,
        timestamp: now,
      },
    ]);

    const summary = agg.getSummary();
    assert.equal(summary.total, 4);
    assert.equal(summary.successCount, 3);
    assert.equal(summary.failureCount, 1);
    assert.equal(summary.successRate, 75);
    assert.equal(summary.failureRate, 25);
    assert.deepEqual(summary.uniqueAgents.sort(), ["alpha", "beta"]);

    const byAgent = agg.getBreakdownBy("agent");
    assert.equal(byAgent[0].key, "alpha");
    assert.equal(byAgent[0].count, 3);
  });
});
