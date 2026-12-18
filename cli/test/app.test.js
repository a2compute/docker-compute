/**
 * Unit tests for `cli/app.js` container identifier parsing and input validation.
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
  parseContainerIdentifier,
  visitUrl,
  openBrowser,
} = require("../app");

describe("cli/app parseContainerIdentifier", () => {
  it("extracts a 12-char or 64-char hex Docker ID from name_id syntax", () => {
    assert.equal(
      parseContainerIdentifier("ubuntunode_c564e55f2d6f"),
      "c564e55f2d6f",
    );
    const fullHex = "a".repeat(64);
    assert.equal(parseContainerIdentifier(`worker_${fullHex}`), fullHex);
  });

  it("preserves plain container names with underscores, hyphens, and dots", () => {
    assert.equal(parseContainerIdentifier("agent-pc.01"), "agent-pc.01");
    assert.equal(parseContainerIdentifier("  worker_alpha  "), "worker_alpha");
    assert.equal(parseContainerIdentifier("web_server_01"), "web_server_01");
  });

  it("rejects empty, flag-like, and shell-metacharacter inputs", () => {
    for (const bad of [
      "",
      "   ",
      null,
      undefined,
      123,
      "-rf",
      "--privileged",
      "pc1; rm -rf /",
      "pc1$(whoami)",
      "pc1`id`",
      "pc 1",
    ]) {
      assert.throws(() => parseContainerIdentifier(bad));
    }
  });
});

describe("cli/app browser helper input validation", () => {
  it("rejects empty or NUL-injected URLs in visitUrl and openBrowser", async () => {
    for (const badUrl of ["", "   ", null, "https://example.com/\0evil"]) {
      await assert.rejects(
        () => visitUrl("valid-pc", badUrl),
        /URL must be a valid non-empty string/,
      );
      await assert.rejects(
        () => openBrowser("valid-pc", badUrl),
        /URL must be a valid non-empty string/,
      );
    }
  });
});
