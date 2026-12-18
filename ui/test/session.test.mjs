/**
 * Unit tests for browser session token management and authenticated fetch
 * helpers in `ui/src/helpers/fleetApi.js`.
 */

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import {
  getBrowserSessionToken,
  setBrowserSessionToken,
  authHeaders,
  apiFetch,
} from "../src/helpers/fleetApi.js";

/** Creates a minimal in-memory Storage polyfill for Node test execution. */
function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

describe("ui/helpers/fleetApi session token & authHeaders", () => {
  const originalLocalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage();
  });

  afterEach(() => {
    globalThis.localStorage = originalLocalStorage;
    globalThis.fetch = originalFetch;
  });

  it("persists, retrieves, and clears the browser session token", () => {
    assert.equal(getBrowserSessionToken(), null);

    setBrowserSessionToken("a2c_sess_ui_token_123");
    assert.equal(getBrowserSessionToken(), "a2c_sess_ui_token_123");

    setBrowserSessionToken(null);
    assert.equal(getBrowserSessionToken(), null);
  });

  it("injects Authorization Bearer header only when a token is stored", () => {
    assert.deepEqual(authHeaders({ "X-Test": "1" }), { "X-Test": "1" });

    setBrowserSessionToken("a2c_sess_abc");
    assert.deepEqual(authHeaders({ "Content-Type": "application/json" }), {
      Authorization: "Bearer a2c_sess_abc",
      "Content-Type": "application/json",
    });
  });

  it("attaches auth headers on apiFetch while preserving caller options", async () => {
    setBrowserSessionToken("a2c_sess_fetch_xyz");

    let captured = null;
    globalThis.fetch = async (url, opts) => {
      captured = { url, opts };
      return { ok: true, status: 200, json: async () => ({ success: true }) };
    };

    await apiFetch("http://localhost:3813/api/containers", {
      method: "POST",
      headers: { "X-Custom": "yes" },
      body: JSON.stringify({ test: true }),
    });

    assert.equal(captured.url, "http://localhost:3813/api/containers");
    assert.equal(captured.opts.method, "POST");
    assert.equal(captured.opts.headers.Authorization, "Bearer a2c_sess_fetch_xyz");
    assert.equal(captured.opts.headers["X-Custom"], "yes");
  });
});
