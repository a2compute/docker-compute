/**
 * HTTP and WebSocket client helpers for the vncAPI.
 * All functions use only Node.js built-ins plus the `ws` package.
 */

"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const crypto = require("crypto");
const { URL } = require("url");
const WebSocket = require("ws");
const {
  API_URL,
  AGENT_NAME,
  USERNAME,
  SESSION_KEY,
  API_KEY,
  SSO_TOKEN,
  PRIVATE_KEY_PATH,
} = require("./config");

/**
 * Builds authentication headers for HTTP and WebSocket requests.
 * Precedence:
 *  1. Explicit environment variables (`A2COMPUTE_API_KEY` -> `A2COMPUTE_SESSION_KEY` -> `A2COMPUTE_SSO_TOKEN` -> `A2COMPUTE_PRIVATE_KEY_PATH`)
 *  2. Saved config file credentials (`apiKey` -> `sessionKey` -> `ssoToken` -> `privateKeyPath`)
 *     (Long-lived SSO token is automatically used whenever no API key is configured.)
 *
 * @param {string} method - HTTP request method (e.g. `'GET'`, `'POST'`).
 * @param {string} pathWithQuery - Request pathname and query string used for Ed25519 request signing.
 * @returns {Record<string, string>} Dictionary of authentication headers to attach to the request.
 * @example
 * ```js
 * const headers = buildAuthHeaders("GET", "/api/containers");
 * ```
 */
function buildAuthHeaders(method, pathWithQuery) {
  const headers = {};
  const envApiKey = process.env.A2COMPUTE_API_KEY;
  if (envApiKey) {
    headers["x-api-key"] = envApiKey;
    headers["Authorization"] = `Bearer ${envApiKey}`;
    return headers;
  }

  const envSessionKey = process.env.A2COMPUTE_SESSION_KEY;
  if (envSessionKey) {
    headers["Authorization"] = `Bearer ${envSessionKey}`;
    return headers;
  }

  const envSsoToken = process.env.A2COMPUTE_SSO_TOKEN;
  if (envSsoToken) {
    headers["Authorization"] = `Bearer ${envSsoToken}`;
    return headers;
  }

  const envPrivPath = process.env.A2COMPUTE_PRIVATE_KEY_PATH;
  const keyId = process.env.A2COMPUTE_NAME || AGENT_NAME || process.env.A2COMPUTE_USERNAME || USERNAME;
  if (envPrivPath && keyId && fs.existsSync(envPrivPath)) {
    const signed = signRequestHeaders(method, pathWithQuery, envPrivPath, keyId);
    if (signed) return signed;
  }

  if (API_KEY) {
    headers["x-api-key"] = API_KEY;
    headers["Authorization"] = `Bearer ${API_KEY}`;
    return headers;
  }

  if (SESSION_KEY) {
    headers["Authorization"] = `Bearer ${SESSION_KEY}`;
    return headers;
  }

  if (SSO_TOKEN) {
    headers["Authorization"] = `Bearer ${SSO_TOKEN}`;
    return headers;
  }

  if (PRIVATE_KEY_PATH && keyId && fs.existsSync(PRIVATE_KEY_PATH)) {
    const signed = signRequestHeaders(method, pathWithQuery, PRIVATE_KEY_PATH, keyId);
    if (signed) return signed;
  }
  return headers;
}

/**
 * Signs an API request using an Ed25519 private key PEM file and returns signature headers.
 *
 * @param {string} method - HTTP request method (e.g. `'GET'`, `'POST'`).
 * @param {string} pathWithQuery - Request pathname and query string to include in the signed payload.
 * @param {string} privPath - Absolute or relative filesystem path to the Ed25519 private key PEM file.
 * @param {string} keyId - Principal or agent identifier sent in the `x-a2c-key-id` header.
 * @returns {{ "x-a2c-key-id": string, "x-a2c-timestamp": string, "x-a2c-nonce": string, "x-a2c-signature": string } | null} Signed request headers, or `null` if reading or signing fails.
 */
function signRequestHeaders(method, pathWithQuery, privPath, keyId) {
  try {
    const privPem = fs.readFileSync(privPath, "utf8");
    const ts = String(Date.now());
    const nonce = crypto.randomBytes(12).toString("hex");
    const payload = `${method.toUpperCase()}\n${pathWithQuery}\n${ts}\n${nonce}`;
    const sig = crypto.sign(null, Buffer.from(payload, "utf8"), privPem).toString("base64");
    return {
      "x-a2c-key-id": keyId,
      "x-a2c-timestamp": ts,
      "x-a2c-nonce": nonce,
      "x-a2c-signature": sig,
    };
  } catch {
    return null;
  }
}

/**
 * Shared JSON HTTP helper usable with any explicit URL (e.g. during `a2compute login`
 * before config constants are loaded).
 *
 * @param {string} method - HTTP method such as `'GET'`, `'POST'`, `'PATCH'`, or `'DELETE'`.
 * @param {string} fullUrl - Complete target URL including protocol, host, path, and optional query string.
 * @param {object | null} [body=null] - Optional JSON-serializable request payload.
 * @param {Record<string, string>} [extraHeaders={}] - Additional HTTP headers merged into the request.
 * @returns {Promise<object>} Parsed JSON response object returned by the server.
 * @example
 * ```js
 * const res = await apiCallRaw("POST", "http://localhost:3813/api/auth/login", {
 *   identifier: "alice",
 *   password: "secret",
 * });
 * ```
 */
function apiCallRaw(method, fullUrl, body = null, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(fullUrl);
    const lib = target.protocol === "https:" ? https : http;
    const pathWithQuery = target.pathname + target.search;
    const payload = body ? JSON.stringify(body) : null;
    const options = {
      hostname: target.hostname,
      port: target.port || (target.protocol === "https:" ? 443 : 80),
      path: pathWithQuery,
      method,
      headers: {
        "Content-Type": "application/json",
        ...extraHeaders,
        ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
      },
    };

    const req = lib.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => {
        data += chunk;
      });
      res.on("end", () => {
        try {
          const parsed = JSON.parse(data);
          if (res.statusCode === 401 && parsed && parsed.error) {
            parsed.error = `${parsed.error} (Run "a2compute login --sso", "a2compute login", or "a2compute config --api-key <KEY>".)`;
          }
          resolve(parsed);
        } catch {
          reject(
            new Error(
              `Non-JSON response (HTTP ${res.statusCode}): ${data.slice(0, 120)}`,
            ),
          );
        }
      });
    });

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/**
 * Makes an authenticated HTTP request to the configured vncAPI and returns parsed JSON.
 *
 * @param {string} method - HTTP method such as `'GET'`, `'POST'`, `'PATCH'`, or `'DELETE'`.
 * @param {string} path - API path (with optional query string) appended to `API_URL`.
 * @param {object | null} [body=null] - Optional JSON-serializable request payload.
 * @returns {Promise<object>} Parsed JSON response object from the vncAPI.
 * @example
 * ```js
 * const data = await apiCall("GET", "/api/containers");
 * ```
 */
function apiCall(method, path, body = null) {
  const target = new URL(API_URL + path);
  const pathWithQuery = target.pathname + target.search;
  return apiCallRaw(method, target.toString(), body, {
    ...(AGENT_NAME ? { "x-agent-name": AGENT_NAME } : {}),
    ...buildAuthHeaders(method, pathWithQuery),
  });
}

/**
 * Opens a WebSocket connection to the vncAPI.
 * Converts the http(s):// base URL to ws(s)://.
 *
 * @param {string} path - API WebSocket path (e.g. `'/api/container/myname/ssh'`).
 * @param {string} [subprotocol] - Optional WebSocket subprotocol name (e.g. `'tty'`).
 * @returns {WebSocket} Active WebSocket client instance.
 * @example
 * ```js
 * const ws = apiWs("/api/container/my-pc/ssh", "tty");
 * ```
 */
function apiWs(path, subprotocol) {
  const wsBase = API_URL.replace(/^http/, "ws");
  const url = wsBase + path;
  const headers = buildAuthHeaders("GET", path);
  const opts = Object.keys(headers).length ? { headers } : undefined;
  return subprotocol ? new WebSocket(url, [subprotocol], opts) : new WebSocket(url, opts);
}

/**
 * Makes a streaming HTTP request and forwards SSE `data:` frames to a callback.
 * Resolves when the response ends. Rejects on network error.
 *
 * @param {'GET' | 'POST'} method - HTTP method for the streaming request.
 * @param {string} path - API path appended to `API_URL`.
 * @param {object | null} body - Optional JSON-serializable request body.
 * @param {(msg: object) => void} onData - Callback invoked with each parsed JSON SSE event payload.
 * @returns {Promise<void>} Resolves when the HTTP response stream closes.
 * @example
 * ```js
 * await apiStream("POST", "/api/container/my-pc/streambash", { command: "ls -la" }, (msg) => {
 *   if (msg.type === "stdout") process.stdout.write(msg.chunk);
 * });
 * ```
 */
function apiStream(method, path, body, onData) {
  return new Promise((resolve, reject) => {
    const target = new URL(API_URL + path);
    const lib = target.protocol === "https:" ? https : http;
    const pathWithQuery = target.pathname + target.search;
    const payload = body ? JSON.stringify(body) : null;
    const options = {
      hostname: target.hostname,
      port: target.port || (target.protocol === "https:" ? 443 : 80),
      path: pathWithQuery,
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...(AGENT_NAME ? { "x-agent-name": AGENT_NAME } : {}),
        ...buildAuthHeaders(method, pathWithQuery),
        ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
      },
    };

    const req = lib.request(options, (res) => {
      let buf = "";
      res.on("data", (chunk) => {
        buf += chunk.toString();
        const lines = buf.split("\n");
        buf = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            onData(JSON.parse(line.slice(6)));
          } catch {}
        }
      });
      res.on("end", resolve);
    });

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

module.exports = { apiCall, apiCallRaw, apiWs, apiStream, buildAuthHeaders };
