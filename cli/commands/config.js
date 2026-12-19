/**
 * config command — get or set A2Compute SDK configuration.
 *
 * Usage:
 *   a2compute config                                         # show current config
 *   a2compute config --url <API_URL>                         # set API URL
 *   a2compute config --ui-url <UI_URL>                       # set UI URL
 *   a2compute config --url <API_URL> --ui-url <UI_URL>       # set both URLs
 *   a2compute config --clear-url                             # reset API URL to default
 *   a2compute config --clear-ui-url                          # reset UI URL to default
 *   a2compute config --reset                                 # reset entire config to defaults
 */

"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { getFlag } = require("../lib/flags");
const { chalk, printSuccess, printInfo, printKeyValue } = require("../lib/ui");
const {
  DEFAULT_API_URL,
  DEFAULT_UI_URL,
  normalizeUrl,
} = require("../config");

const CONFIG_DIR = path.join(os.homedir(), ".a2compute");
const CONFIG_PATH = path.join(CONFIG_DIR, "config.json");

/**
 * Reads and parses `~/.a2compute/config.json`, returning an empty object if absent or unparseable.
 *
 * @returns {Record<string, any>} Parsed configuration object.
 * @example
 * ```js
 * const cfg = readConfigFile();
 * console.log(cfg.url);
 * ```
 */
function readConfigFile() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  } catch {
    return {};
  }
}

/**
 * Persists a configuration object to `~/.a2compute/config.json`, creating the directory if needed.
 *
 * @param {Record<string, any>} cfg - Configuration object to serialize and save.
 * @example
 * ```js
 * writeConfigFile({ url: "http://localhost:3813", agentName: "my-agent" });
 * ```
 */
function writeConfigFile(cfg) {
  if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf8");
}

/**
 * Builds shell-specific environment export commands for Bash/Zsh, PowerShell, and cmd.exe.
 *
 * @param {Record<string, string>} vars - Map of environment variable names to string values.
 * @returns {{ bash: string[], powershell: string[], cmd: string[] }} Formatted export lines per shell.
 */
function buildExportLines(vars) {
  const bash = [],
    powershell = [],
    cmd = [];
  for (const [key, value] of Object.entries(vars)) {
    bash.push(`export ${key}="${value}"`);
    powershell.push(`$env:${key}="${value}"`);
    cmd.push(`set ${key}=${value}`);
  }
  return { bash, powershell, cmd };
}

/**
 * Prints shell-specific environment export hints for updated configuration values.
 *
 * @param {Record<string, string>} vars - Map of environment variable names to values.
 */
function printExportHints(vars) {
  const entries = Object.keys(vars);
  if (entries.length === 0) return;

  const lines = buildExportLines(vars);
  console.log(chalk.dim("  To also apply in your current shell session:\n"));

  if (os.platform() === "win32") {
    console.log("  PowerShell:");
    lines.powershell.forEach((l) => console.log("    " + l));
    console.log("");
    console.log("  Command Prompt (cmd.exe):");
    lines.cmd.forEach((l) => console.log("    " + l));
    console.log("");
    console.log(
      "  To persist across sessions, add the PowerShell line(s) to your $PROFILE.",
    );
  } else {
    console.log("  Bash / Zsh:");
    lines.bash.forEach((l) => console.log("    " + l));
    console.log("");
    console.log(
      "  Add these to ~/.bashrc or ~/.zshrc to persist across sessions.",
    );
  }
  console.log("");
}

/**
 * Views, updates, or clears A2Compute CLI configuration and stored authentication credentials (`a2compute config`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--sso`, `--url`, `--ui-url`, `--apikey`, `--username`, `--pkey`, `--name`, `--session-key`, `--privkey`, `--clear-url`, `--clear-ui-url`, `--clear-apikey`, `--clear-auth`, `--reset`).
 * @returns {Promise<void>} Resolves once configuration has been displayed or updated.
 * @example
 * ```js
 * await cmdConfig({ url: "https://api.example.com", "ui-url": "https://app.example.com" });
 * ```
 */
async function cmdConfig(flags) {
  if (getFlag(flags, "sso")) {
    const { cmdLoginSso } = require("./auth");
    return cmdLoginSso(flags);
  }

  const url = getFlag(flags, "url", "u");
  const uiUrl = getFlag(flags, "ui-url");
  const username = getFlag(flags, "username");
  const pkey = getFlag(flags, "pkey");
  const name = getFlag(flags, "name");
  const sessionKey = getFlag(flags, "session-key");
  const apiKey = getFlag(flags, "apikey") || getFlag(flags, "api-key");
  const privkey = getFlag(flags, "privkey");
  const clearUrl = getFlag(flags, "clear-url");
  const clearUiUrl = getFlag(flags, "clear-ui-url");
  const clearAuth = getFlag(flags, "clear-auth");
  const clearApiKey =
    getFlag(flags, "clear-apikey") || getFlag(flags, "clear-api-key");
  const resetAll = getFlag(flags, "reset");

  if (resetAll) {
    try {
      fs.rmSync(CONFIG_PATH, { force: true });
    } catch {
      writeConfigFile({});
    }
    console.log("");
    printSuccess(`Reset all configuration to defaults (${chalk.cyan(CONFIG_PATH)})`);
    console.log(
      `    ${chalk.dim("API URL:")} ${chalk.cyan(DEFAULT_API_URL)}\n    ${chalk.dim("UI URL: ")} ${chalk.cyan(DEFAULT_UI_URL)}\n`,
    );
    const activeEnv = [
      "A2COMPUTE_API_URL",
      "A2COMPUTE_UI_URL",
      "A2COMPUTE_API_KEY",
      "A2COMPUTE_SESSION_KEY",
      "A2COMPUTE_SSO_TOKEN",
      "A2COMPUTE_NAME",
      "A2COMPUTE_USERNAME",
      "A2COMPUTE_PUBLIC_KEY",
      "A2COMPUTE_PRIVATE_KEY_PATH",
    ].filter((k) => Boolean(process.env[k]));
    if (activeEnv.length > 0) {
      printInfo(
        `Shell environment variable(s) still active and will take precedence until unset: ${chalk.cyan(activeEnv.join(", "))}\n`,
      );
    }
    return;
  }

  if (clearApiKey) {
    const cfg = readConfigFile();
    delete cfg.apiKey;
    writeConfigFile(cfg);
    console.log("");
    printSuccess(`Cleared saved API key from ${chalk.cyan(CONFIG_PATH)}\n`);
    return;
  }

  if (clearAuth) {
    const cfg = readConfigFile();
    delete cfg.sessionKey;
    delete cfg.ssoToken;
    delete cfg.ssoSessionName;
    delete cfg.ssoSessionId;
    delete cfg.apiKey;
    delete cfg.privateKeyPath;
    writeConfigFile(cfg);
    console.log("");
    printSuccess(
      `Cleared saved authentication credentials from ${chalk.cyan(CONFIG_PATH)}\n`,
    );
    return;
  }

  if (clearUrl || clearUiUrl) {
    const cfg = readConfigFile();
    if (clearUrl) delete cfg.url;
    if (clearUiUrl) delete cfg.uiUrl;
    writeConfigFile(cfg);
    console.log("");
    const cleared = [
      clearUrl ? `API URL (default: ${DEFAULT_API_URL})` : null,
      clearUiUrl ? `UI URL (default: ${DEFAULT_UI_URL})` : null,
    ]
      .filter(Boolean)
      .join(" and ");
    printSuccess(`Reset ${cleared} in ${chalk.cyan(CONFIG_PATH)}\n`);
    return;
  }

  const hasUpdates = Boolean(
    url || uiUrl || username || pkey || name || sessionKey || apiKey || privkey,
  );

  // --- No flags → display current config ---
  if (!hasUpdates) {
    const file = readConfigFile();

    const apiUrlVal =
      normalizeUrl(process.env.A2COMPUTE_API_URL) ||
      normalizeUrl(file.url) ||
      null;
    const uiUrlVal =
      normalizeUrl(process.env.A2COMPUTE_UI_URL) ||
      normalizeUrl(file.uiUrl) ||
      null;

    const current = {
      url: apiUrlVal,
      uiUrl: uiUrlVal,
      username: process.env.A2COMPUTE_USERNAME || file.username || null,
      publicKey: process.env.A2COMPUTE_PUBLIC_KEY || file.publicKey || null,
      agentName: process.env.A2COMPUTE_NAME || file.agentName || null,
      apiKey: process.env.A2COMPUTE_API_KEY || file.apiKey || null,
      sessionKey: process.env.A2COMPUTE_SESSION_KEY || file.sessionKey || null,
      ssoToken: process.env.A2COMPUTE_SSO_TOKEN || file.ssoToken || null,
      ssoSessionName: file.ssoSessionName || null,
      privateKeyPath:
        process.env.A2COMPUTE_PRIVATE_KEY_PATH || file.privateKeyPath || null,
    };

    const ssoDisplay = current.ssoToken
      ? `${chalk.magenta(current.ssoToken.slice(0, 14) + "...")}${current.ssoSessionName ? chalk.dim(` (${current.ssoSessionName})`) : ""}${current.apiKey ? chalk.dim(" [standby — API key active]") : chalk.green(" [active]")}`
      : null;

    printKeyValue(
      [
        [
          "API URL",
          current.url
            ? chalk.cyan(current.url)
            : chalk.dim(`${DEFAULT_API_URL} (default)`),
        ],
        [
          "UI URL",
          current.uiUrl
            ? chalk.cyan(current.uiUrl)
            : chalk.dim(`${DEFAULT_UI_URL} (default)`),
        ],
        ["Username", current.username ? chalk.white(current.username) : null],
        [
          "Public Key",
          current.publicKey
            ? chalk.dim(current.publicKey.slice(0, 32) + "...")
            : null,
        ],
        [
          "Agent Name",
          current.agentName ? chalk.bold.white(current.agentName) : null,
        ],
        [
          "API Key",
          current.apiKey ? chalk.green(current.apiKey.slice(0, 15) + "...") : null,
        ],
        [
          "Session Key",
          current.sessionKey
            ? chalk.yellow(current.sessionKey.slice(0, 14) + "...")
            : null,
        ],
        ["SSO Token", ssoDisplay],
        [
          "Private Key",
          current.privateKeyPath ? chalk.cyan(current.privateKeyPath) : null,
        ],
        ["Config File", chalk.dim(CONFIG_PATH)],
      ],
      "A2Compute Configuration",
    );
    return;
  }

  // --- Merge requested updates into ~/.a2compute/config.json ---
  const cfg = readConfigFile();
  const toExport = {};

  if (url) {
    const cleanUrl = normalizeUrl(url);
    if (cleanUrl) {
      cfg.url = cleanUrl;
      toExport.A2COMPUTE_API_URL = cfg.url;
    }
  }
  if (uiUrl) {
    const cleanUiUrl = normalizeUrl(uiUrl);
    if (cleanUiUrl) {
      cfg.uiUrl = cleanUiUrl;
      toExport.A2COMPUTE_UI_URL = cfg.uiUrl;
    }
  }
  if (name) {
    cfg.agentName = String(name);
    toExport.A2COMPUTE_NAME = cfg.agentName;
  }
  if (username) {
    cfg.username = String(username);
    toExport.A2COMPUTE_USERNAME = cfg.username;
  }
  if (pkey) {
    cfg.publicKey = String(pkey);
    toExport.A2COMPUTE_PUBLIC_KEY = cfg.publicKey;
  }
  if (apiKey) {
    cfg.apiKey = String(apiKey);
    if (!sessionKey) {
      delete cfg.sessionKey;
      delete cfg.privateKeyPath;
    }
    toExport.A2COMPUTE_API_KEY = cfg.apiKey;
  }
  if (sessionKey) {
    cfg.sessionKey = String(sessionKey);
    if (!apiKey) delete cfg.apiKey;
    toExport.A2COMPUTE_SESSION_KEY = cfg.sessionKey;
  }
  if (privkey) {
    cfg.privateKeyPath = String(privkey);
    toExport.A2COMPUTE_PRIVATE_KEY_PATH = cfg.privateKeyPath;
  }

  writeConfigFile(cfg);

  console.log("");
  printSuccess(`Config saved → ${chalk.cyan(CONFIG_PATH)}\n`);
  printExportHints(toExport);
}

module.exports = { cmdConfig, readConfigFile, writeConfigFile };
