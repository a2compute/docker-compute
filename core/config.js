/**
 * SDK configuration — shared by the CLI and any future packages.
 * Priority order: environment variable > ~/.a2compute/config.json > built-in default.
 * Set values with:  a2compute config --url <URL>
 */

"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");

const CONFIG_PATH = path.join(os.homedir(), ".a2compute", "config.json");

/**
 * Reads and parses the persisted configuration file at `~/.a2compute/config.json`.
 *
 * @returns {Record<string, any>} Parsed configuration object, or an empty object on any read/parse error.
 */
function _loadFile() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  } catch {
    return {};
  }
}

const _file = _loadFile();

/** Base URL of the vncAPI server (trailing slash stripped). */
const API_URL = (
  process.env.A2COMPUTE_API_URL ||
  _file.url ||
  "http://localhost:3813"
).replace(/\/$/, "");

/** Optional authenticated username. */
const USERNAME = process.env.A2COMPUTE_USERNAME || _file.username || null;

/** Optional public key for authenticated requests. */
const PUBLIC_KEY = process.env.A2COMPUTE_PUBLIC_KEY || _file.publicKey || null;

/** Agent name sent as x-agent-name on every API request for activity history. */
const AGENT_NAME = process.env.A2COMPUTE_NAME || _file.agentName || null;

/** Session key (Bearer token) for authenticated API/WebSocket requests. */
const SESSION_KEY =
  process.env.A2COMPUTE_SESSION_KEY || _file.sessionKey || null;

/** User-generated API key (`a2c_pk_...`) sent via `x-api-key` and Bearer headers. */
const API_KEY = process.env.A2COMPUTE_API_KEY || _file.apiKey || null;

/** Long-lived browser SSO token (`a2c_sess_...`), used when no API key is set. */
const SSO_TOKEN = process.env.A2COMPUTE_SSO_TOKEN || _file.ssoToken || null;

/** Path to Ed25519 private key PEM for signed public-key authentication. */
const PRIVATE_KEY_PATH =
  process.env.A2COMPUTE_PRIVATE_KEY_PATH || _file.privateKeyPath || null;

/** Sensible defaults used when command flags are omitted. */
const DEFAULTS = {
  containerType: "desktop",
  password: "alpine",
  filesPath: "/root",
};

/**
 * Checks that the API URL or authentication credentials have been explicitly configured
 * via environment variables or the config file. Exits with code 1 and a helpful message if not.
 *
 * @example
 * ```js
 * const { ensureConfigured } = require("a2compute-core").config;
 * ensureConfigured();
 * ```
 */
function ensureConfigured() {
  const hasEnv =
    !!process.env.A2COMPUTE_API_URL ||
    !!process.env.A2COMPUTE_API_KEY ||
    !!process.env.A2COMPUTE_SESSION_KEY ||
    !!process.env.A2COMPUTE_SSO_TOKEN;
  const hasFile =
    !!_file.url || !!_file.apiKey || !!_file.sessionKey || !!_file.ssoToken;
  if (!hasEnv && !hasFile) {
    console.error("\n  A2Compute is not configured yet.");
    console.error("  Sign in or set your API key / API URL first:\n");
    console.error("    a2compute login --sso");
    console.error("    a2compute config --apikey <API_KEY>");
    console.error("    a2compute config --url <API_URL>\n");
    console.error("  Default URL if omitted: http://localhost:3813\n");
    process.exit(1);
  }
}

/**
 * Checks that an agent name or authentication credential has been configured via
 * environment variables or the config file. Exits with code 1 and a helpful message if not.
 *
 * @example
 * ```js
 * const { ensureNamed } = require("a2compute-core").config;
 * ensureNamed();
 * ```
 */
function ensureNamed() {
  if (!AGENT_NAME && !SESSION_KEY && !API_KEY && !SSO_TOKEN && !USERNAME) {
    console.error("\n  A2Compute identity/credentials are not set.");
    console.error("  Authenticate with one of:\n");
    console.error("    a2compute login --sso");
    console.error("    a2compute login");
    console.error("    a2compute config --api-key <API_KEY>");
    console.error("    a2compute config --name <AGENT_NAME>\n");
    process.exit(1);
  }
}

module.exports = {
  API_URL,
  USERNAME,
  PUBLIC_KEY,
  AGENT_NAME,
  SESSION_KEY,
  API_KEY,
  SSO_TOKEN,
  PRIVATE_KEY_PATH,
  DEFAULTS,
  ensureConfigured,
  ensureNamed,
};
