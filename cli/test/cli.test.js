/**
 * Subprocess smoke tests for the `a2compute` CLI entrypoint (`cli/cli.js`).
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const CLI_BIN = path.resolve(__dirname, "..", "cli.js");

/** Runs `node cli/cli.js ...args` and resolves with exit code and output. */
function runCli(args, extraEnv = {}) {
  const env = { ...process.env, NO_COLOR: "1", ...extraEnv };
  for (const [k, v] of Object.entries(extraEnv)) {
    if (v === undefined) delete env[k];
  }
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [CLI_BIN, ...args],
      { env, windowsHide: true },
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

describe("cli/cli.js config URL lifecycle & env overrides", () => {
  it("sets, clears, and resets API/UI URLs without suggesting sticky shell exports", async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "a2c-cli-cfg-"));
    const cleanEnv = {
      HOME: tmpHome,
      USERPROFILE: tmpHome,
      A2COMPUTE_API_URL: undefined,
      A2COMPUTE_UI_URL: undefined,
    };
    const cfgPath = path.join(tmpHome, ".a2compute", "config.json");

    try {
      const setRes = await runCli(
        ["config", "--url", "https://api.example.com/", "--ui-url", "https://app.example.com/"],
        cleanEnv,
      );
      assert.equal(setRes.code, 0);
      assert.doesNotMatch(setRes.stdout, /export A2COMPUTE_API_URL|\$env:A2COMPUTE_API_URL/i);

      const saved = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      assert.equal(saved.url, "https://api.example.com");
      assert.equal(saved.uiUrl, "https://app.example.com");

      const clearRes = await runCli(["config", "--clear-url"], cleanEnv);
      assert.equal(clearRes.code, 0);
      const afterClear = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      assert.equal(afterClear.url, undefined);
      assert.equal(afterClear.uiUrl, "https://app.example.com");

      const showAfterClear = await runCli(["config"], cleanEnv);
      assert.equal(showAfterClear.code, 0);
      assert.match(showAfterClear.stdout, /http:\/\/localhost:3813 \(default\)/);
      assert.match(showAfterClear.stdout, /https:\/\/app\.example\.com/);

      const resetRes = await runCli(["config", "--reset"], cleanEnv);
      assert.equal(resetRes.code, 0);
      assert.equal(fs.existsSync(cfgPath), false);

      const showAfterReset = await runCli(["config"], cleanEnv);
      assert.equal(showAfterReset.code, 0);
      assert.match(showAfterReset.stdout, /http:\/\/localhost:3813 \(default\)/);
      assert.match(showAfterReset.stdout, /http:\/\/localhost:3737 \(default\)/);
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("labels active env var overrides and prints unset instructions on clear/reset", async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "a2c-cli-env-"));
    const overrideEnv = {
      HOME: tmpHome,
      USERPROFILE: tmpHome,
      A2COMPUTE_API_URL: "https://sticky-env.example.com",
      A2COMPUTE_UI_URL: undefined,
    };

    try {
      const showRes = await runCli(["config"], overrideEnv);
      assert.equal(showRes.code, 0);
      assert.match(
        showRes.stdout,
        /https:\/\/sticky-env\.example\.com \(from env A2COMPUTE_API_URL\)/,
      );

      const clearRes = await runCli(["config", "--clear-url"], overrideEnv);
      assert.equal(clearRes.code, 0);
      assert.match(clearRes.stdout, /A2COMPUTE_API_URL/);
      assert.match(clearRes.stdout, /Remove-Item Env:A2COMPUTE_API_URL|unset A2COMPUTE_API_URL/);

      const resetRes = await runCli(["config", "--reset"], overrideEnv);
      assert.equal(resetRes.code, 0);
      assert.match(resetRes.stdout, /A2COMPUTE_API_URL/);
      assert.match(resetRes.stdout, /Remove-Item Env:A2COMPUTE_API_URL|unset A2COMPUTE_API_URL/);
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("rejects --url without a value instead of saving boolean true", async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "a2c-cli-noval-"));
    try {
      const res = await runCli(["config", "--url"], {
        HOME: tmpHome,
        USERPROFILE: tmpHome,
      });
      assert.notEqual(res.code, 0);
      assert.match(res.stdout + res.stderr, /--url requires a value/i);
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});
