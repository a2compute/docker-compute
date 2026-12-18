/**
 * config command — get or set A2Compute SDK configuration.
 *
 * Usage:
 *   a2compute config                                    # show current config
 *   a2compute config --url <URL>                        # set API URL
 *   a2compute config --url <URL> --username <u>         # set URL + username
 *   a2compute config --url <URL> --pkey <publicKey>     # set URL + public key
 */

"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { getFlag } = require("../lib/flags");
const { printError } = require("../lib/display");
const { chalk, printSuccess, printKeyValue } = require("../lib/ui");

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
 * Views, updates, or clears A2Compute CLI configuration and stored authentication credentials (`a2compute config`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--sso`, `--url`, `--apikey`, `--username`, `--pkey`, `--name`, `--session-key`, `--privkey`, `--clear-apikey`, `--clear-auth`).
 * @returns {Promise<void>} Resolves once configuration has been displayed or updated.
 * @example
 * ```js
 * await cmdConfig({ url: "http://localhost:3813", name: "agent-1" });
 * ```
 */
async function cmdConfig(flags) {
  if (getFlag(flags, "sso")) {
    const { cmdLoginSso } = require("./auth");
    return cmdLoginSso(flags);
  }

  const url = getFlag(flags, "url", "u");
  const username = getFlag(flags, "username");
  const pkey = getFlag(flags, "pkey");
  const name = getFlag(flags, "name");
  const sessionKey = getFlag(flags, "session-key");
  const apiKey = getFlag(flags, "apikey") || getFlag(flags, "api-key");
  const privkey = getFlag(flags, "privkey");
  const clearAuth = getFlag(flags, "clear-auth");
  const clearApiKey = getFlag(flags, "clear-apikey") || getFlag(flags, "clear-api-key");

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
    printSuccess(`Cleared saved authentication credentials from ${chalk.cyan(CONFIG_PATH)}\n`);
    return;
  }

  // --- No flags → display current config ---
  if (!url && !username && !pkey && !name && !sessionKey && !apiKey && !privkey) {
    const file = readConfigFile();

    const current = {
      url: process.env.A2COMPUTE_API_URL || file.url || null,
      username: process.env.A2COMPUTE_USERNAME || file.username || null,
      publicKey: process.env.A2COMPUTE_PUBLIC_KEY || file.publicKey || null,
      agentName: process.env.A2COMPUTE_NAME || file.agentName || null,
      apiKey: process.env.A2COMPUTE_API_KEY || file.apiKey || null,
      sessionKey: process.env.A2COMPUTE_SESSION_KEY || file.sessionKey || null,
      ssoToken: process.env.A2COMPUTE_SSO_TOKEN || file.ssoToken || null,
      ssoSessionName: file.ssoSessionName || null,
      privateKeyPath: process.env.A2COMPUTE_PRIVATE_KEY_PATH || file.privateKeyPath || null,
    };

    const ssoDisplay = current.ssoToken
      ? `${chalk.magenta(current.ssoToken.slice(0, 14) + "...")}${current.ssoSessionName ? chalk.dim(` (${current.ssoSessionName})`) : ""}${current.apiKey ? chalk.dim(" [standby — API key active]") : chalk.green(" [active]")}`
      : null;

    printKeyValue(
      [
        ["URL", current.url ? chalk.cyan(current.url) : null],
        ["Username", current.username ? chalk.white(current.username) : null],
        ["Public Key", current.publicKey ? chalk.dim(current.publicKey.slice(0, 32) + "...") : null],
        ["Agent Name", current.agentName ? chalk.bold.white(current.agentName) : null],
        ["API Key", current.apiKey ? chalk.green(current.apiKey.slice(0, 15) + "...") : null],
        ["Session Key", current.sessionKey ? chalk.yellow(current.sessionKey.slice(0, 14) + "...") : null],
        ["SSO Token", ssoDisplay],
        ["Private Key", current.privateKeyPath ? chalk.cyan(current.privateKeyPath) : null],
        ["Config File", chalk.dim(CONFIG_PATH)],
      ],
      "A2Compute Configuration",
    );
    return;
  }

  // --- Updating identity / credential fields without changing URL ---
  if ((name || apiKey || sessionKey || privkey || pkey || username) && !url) {
    const cfg = readConfigFile();
    const toExport = {};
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
      if (!cfg.url) cfg.url = "http://localhost:3813";
      toExport.A2COMPUTE_API_KEY = cfg.apiKey;
      toExport.A2COMPUTE_API_URL = cfg.url;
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

    const lines = buildExportLines(toExport);

    console.log("");
    printSuccess(`Config saved → ${chalk.cyan(CONFIG_PATH)}\n`);
    console.log(chalk.dim("  To also apply in your current shell session:\n"));

    if (os.platform() === "win32") {
      console.log("  PowerShell:");
      lines.powershell.forEach((l) => console.log("    " + l));
      console.log("");
      console.log("  Command Prompt (cmd.exe):");
      lines.cmd.forEach((l) => console.log("    " + l));
      console.log("");
      console.log(
        "  To persist across sessions, add the PowerShell line to your $PROFILE.",
      );
    } else {
      console.log("  Bash / Zsh:");
      lines.bash.forEach((l) => console.log("    " + l));
      console.log("");
      console.log(
        "  Add this to ~/.bashrc or ~/.zshrc to persist across sessions.",
      );
    }

    console.log("");
    return;
  }

  // --- Setting URL (and optionally other values) ---
  if (!url) {
    printError(
      "--url is required when setting config.\n  Run: a2compute config --url <URL>",
    );
  }

  const cleanUrl = String(url).replace(/\/$/, "");

  // Merge with existing file config
  const cfg = readConfigFile();
  cfg.url = cleanUrl;
  if (username) cfg.username = String(username);
  if (pkey) cfg.publicKey = String(pkey);
  if (name) cfg.agentName = String(name);
  if (apiKey) {
    cfg.apiKey = String(apiKey);
    if (!sessionKey) {
      delete cfg.sessionKey;
      delete cfg.privateKeyPath;
    }
  }
  if (sessionKey) {
    cfg.sessionKey = String(sessionKey);
    if (!apiKey) delete cfg.apiKey;
  }
  if (privkey) cfg.privateKeyPath = String(privkey);
  writeConfigFile(cfg);

  // Build env var map for shell export output
  const toExport = { A2COMPUTE_API_URL: cfg.url };
  if (username) toExport.A2COMPUTE_USERNAME = cfg.username;
  if (pkey) toExport.A2COMPUTE_PUBLIC_KEY = cfg.publicKey;
  if (name) toExport.A2COMPUTE_NAME = cfg.agentName;
  if (apiKey) toExport.A2COMPUTE_API_KEY = cfg.apiKey;
  if (sessionKey) toExport.A2COMPUTE_SESSION_KEY = cfg.sessionKey;
  if (privkey) toExport.A2COMPUTE_PRIVATE_KEY_PATH = cfg.privateKeyPath;

  const lines = buildExportLines(toExport);

  console.log("");
  printSuccess(`Config saved → ${chalk.cyan(CONFIG_PATH)}\n`);
  console.log(chalk.dim("  To also apply these in your current shell session:\n"));

  if (os.platform() === "win32") {
    console.log("  PowerShell:");
    lines.powershell.forEach((l) => console.log("    " + l));
    console.log("");
    console.log("  Command Prompt (cmd.exe):");
    lines.cmd.forEach((l) => console.log("    " + l));
    console.log("");
    console.log(
      "  To persist across sessions, add the PowerShell lines to your $PROFILE.",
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

module.exports = { cmdConfig, readConfigFile, writeConfigFile };
