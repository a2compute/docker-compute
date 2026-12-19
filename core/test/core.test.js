/**
 * Unit tests for `core/config.js`, `core/paths.js`, `core/index.js`, and
 * `core/api-client.js` authentication header builders.
 */

"use strict";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const core = require("../index");
const {
  DEFAULTS,
  API_URL,
  UI_URL,
  DEFAULT_API_URL,
  DEFAULT_UI_URL,
  normalizeUrl,
} = require("../config");
const { WORKSPACE_ROOT, LOGS_DIR, PID_FILE_API, PID_FILE_UI } = require("../paths");
const { buildAuthHeaders } = require("../api-client");

describe("core/index barrel exports", () => {
  it("exports config, apiClient, paths, and processManager modules", () => {
    assert.equal(typeof core.config, "object");
    assert.equal(typeof core.apiClient, "object");
    assert.equal(typeof core.paths, "object");
    assert.equal(typeof core.processManager, "object");
    assert.equal(typeof core.processManager.getStatus, "function");
  });
});

describe("core/paths", () => {
  it("resolves WORKSPACE_ROOT to the monorepo root containing package.json", () => {
    assert.ok(path.isAbsolute(WORKSPACE_ROOT));
    assert.ok(fs.existsSync(path.join(WORKSPACE_ROOT, "package.json")));
    assert.equal(LOGS_DIR, path.join(WORKSPACE_ROOT, "logs"));
    assert.ok(PID_FILE_API.startsWith(WORKSPACE_ROOT));
    assert.ok(PID_FILE_UI.startsWith(WORKSPACE_ROOT));
  });
});

describe("core/config", () => {
  it("exposes sensible command defaults", () => {
    assert.equal(DEFAULTS.containerType, "desktop");
    assert.equal(DEFAULTS.password, "alpine");
    assert.equal(DEFAULTS.filesPath, "/root");
  });

  it("normalizes API_URL and UI_URL without appending ports or trailing slashes", () => {
    assert.equal(typeof API_URL, "string");
    assert.ok(API_URL.startsWith("http://") || API_URL.startsWith("https://"));
    assert.ok(!API_URL.endsWith("/"));
    assert.equal(typeof UI_URL, "string");
    assert.ok(UI_URL.startsWith("http://") || UI_URL.startsWith("https://"));
    assert.ok(!UI_URL.endsWith("/"));
    assert.equal(DEFAULT_API_URL, "http://localhost:3813");
    assert.equal(DEFAULT_UI_URL, "http://localhost:3737");
    assert.equal(normalizeUrl("https://example.com///"), "https://example.com");
    assert.equal(normalizeUrl("  "), null);
  });
});

describe("core/api-client buildAuthHeaders", () => {
  const savedEnv = {};
  const keys = [
    "A2COMPUTE_API_KEY",
    "A2COMPUTE_SESSION_KEY",
    "A2COMPUTE_SSO_TOKEN",
    "A2COMPUTE_PRIVATE_KEY_PATH",
    "A2COMPUTE_NAME",
  ];

  /** Snapshots and clears auth env vars before each subtest. */
  function resetAuthEnv() {
    for (const k of keys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
  }

  afterEach(() => {
    for (const k of keys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  it("prioritizes A2COMPUTE_API_KEY over session and SSO tokens", () => {
    resetAuthEnv();
    process.env.A2COMPUTE_API_KEY = "a2c_pk_test_123";
    process.env.A2COMPUTE_SESSION_KEY = "a2c_sess_ignored";
    process.env.A2COMPUTE_SSO_TOKEN = "a2c_sso_ignored";

    const headers = buildAuthHeaders("GET", "/api/containers");
    assert.equal(headers["x-api-key"], "a2c_pk_test_123");
    assert.equal(headers.Authorization, "Bearer a2c_pk_test_123");
  });

  it("falls back to A2COMPUTE_SESSION_KEY when API key is unset", () => {
    resetAuthEnv();
    process.env.A2COMPUTE_SESSION_KEY = "a2c_sess_abc";

    const headers = buildAuthHeaders("POST", "/api/container/pc1/exec");
    assert.equal(headers.Authorization, "Bearer a2c_sess_abc");
    assert.equal(headers["x-api-key"], undefined);
  });

  it("falls back to A2COMPUTE_SSO_TOKEN when API key and session key are unset", () => {
    resetAuthEnv();
    process.env.A2COMPUTE_SSO_TOKEN = "a2c_sess_sso_xyz";

    const headers = buildAuthHeaders("GET", "/api/workspaces");
    assert.equal(headers.Authorization, "Bearer a2c_sess_sso_xyz");
  });

  it("generates a verifiable Ed25519 request signature from A2COMPUTE_PRIVATE_KEY_PATH", () => {
    resetAuthEnv();
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "a2c-core-test-"));
    const keyFile = path.join(tmpDir, "agent.pem");
    fs.writeFileSync(
      keyFile,
      privateKey.export({ type: "pkcs8", format: "pem" }),
      "utf8",
    );

    try {
      process.env.A2COMPUTE_PRIVATE_KEY_PATH = keyFile;
      process.env.A2COMPUTE_NAME = "ci-agent";

      const headers = buildAuthHeaders("POST", "/api/container/pc1/exec?foo=1");
      assert.equal(headers["x-a2c-key-id"], "ci-agent");
      assert.ok(headers["x-a2c-timestamp"]);
      assert.ok(headers["x-a2c-nonce"]);
      assert.ok(headers["x-a2c-signature"]);

      const payload = `POST\n/api/container/pc1/exec?foo=1\n${headers["x-a2c-timestamp"]}\n${headers["x-a2c-nonce"]}`;
      const verified = crypto.verify(
        null,
        Buffer.from(payload, "utf8"),
        publicKey,
        Buffer.from(headers["x-a2c-signature"], "base64"),
      );
      assert.equal(verified, true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
