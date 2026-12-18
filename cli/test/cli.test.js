/**
 * Subprocess smoke tests for the `a2compute` CLI entrypoint (`cli/cli.js`).
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const path = require("node:path");

const CLI_BIN = path.resolve(__dirname, "..", "cli.js");

/** Runs `node cli/cli.js ...args` and resolves with exit code and output. */
function runCli(args) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [CLI_BIN, ...args],
      { env: { ...process.env, NO_COLOR: "1" }, windowsHide: true },
      (err, stdout, stderr) => {
        resolve({
          code: err ? (typeof err.code === "number" ? err.code : 1) : 0,
          stdout: String(stdout || ""),
          stderr: String(stderr || ""),
        });
      },
    );
  });
}

describe("cli/cli.js entrypoint", () => {
  it("prints general usage help and exits 0 on --help", async () => {
    const res = await runCli(["--help"]);
    assert.equal(res.code, 0);
    assert.match(res.stdout, /a2compute/i);
    assert.match(res.stdout, /start/i);
  });

  it("prints command-specific help for `--help start`", async () => {
    const res = await runCli(["--help", "start"]);
    assert.equal(res.code, 0);
    assert.match(res.stdout, /start/i);
    assert.match(res.stdout, /--name/i);
  });

  it("searches help entries with `--help-search`", async () => {
    const res = await runCli(["--help-search", "snapshot"]);
    assert.equal(res.code, 0);
    assert.match(res.stdout, /snapshot/i);
  });

  it("exits non-zero with a helpful message on an unknown command", async () => {
    const res = await runCli(["not-a-real-command-xyz"]);
    assert.notEqual(res.code, 0);
    assert.match(res.stdout + res.stderr, /unknown|not-a-real-command-xyz/i);
  });
});
