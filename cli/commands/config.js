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
const { printError } = require("../lib/display");
const {
  chalk,
  printSuccess,
  printWarn,
  printKeyValue,
} = require("../lib/ui");
const {
  DEFAULT_API_URL,
  DEFAULT_UI_URL,
  normalizeUrl,
} = require("../config");

const CONFIG_DIR = path.join(os.homedir(), ".a2compute");
const CONFIG_PATH = path.join(CONFIG_DIR, "config.json");

const CONFIG_ENV_VARS = [
  "A2COMPUTE_API_URL",
  "A2COMPUTE_UI_URL",
  "A2COMPUTE_API_KEY",
  "A2COMPUTE_SESSION_KEY",
  "A2COMPUTE_SSO_TOKEN",
  "A2COMPUTE_NAME",
  "A2COMPUTE_USERNAME",
  "A2COMPUTE_PUBLIC_KEY",
  "A2COMPUTE_PRIVATE_KEY_PATH",
];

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
 * Builds shell-specific commands to unset environment variables that override `~/.a2compute/config.json`.
 *
 * @param {string[]} envVars - List of environment variable names to unset.
 * @returns {{ bash: string[], powershell: string[], cmd: string[] }} Unset commands per shell.
 */
function buildUnsetLines(envVars) {
  return {
    bash: envVars.map((k) => `unset ${k}`),
    powershell: envVars.map((k) => `Remove-Item Env:${k}`),
    cmd: envVars.map((k) => `set ${k}=`),
  };
}

/**
 * Warns when active shell environment variables override `~/.a2compute/config.json`
 * and prints platform-specific commands to unset them.
 *
 * @param {string[]} envVars - Environment variable names to check in `process.env`.
 */
function warnActiveEnvOverrides(envVars) {
  const active = envVars.filter((k) => Boolean(String(process.env[k] ?? "").trim()));
  if (active.length === 0) return;

  const lines = buildUnsetLines(active);
  printWarn(
    `Shell environment variable(s) are still set and override ${CONFIG_PATH}: ${active.join(", ")}`,
  );
  console.log(
    chalk.dim("  Unset them in this terminal (or open a new terminal) so your config change takes effect:\n"),
  );
  if (os.platform() === "win32") {
    console.log("  PowerShell:");
    lines.powershell.forEach((l) => console.log("    " + chalk.cyan(l)));
    console.log("");
    console.log("  Command Prompt (cmd.exe):");
    lines.cmd.forEach((l) => console.log("    " + chalk.cyan(l)));
  } else {
    console.log("  Bash / Zsh:");
    lines.bash.forEach((l) => console.log("    " + chalk.cyan(l)));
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

  const rawUrl = getFlag(flags, "url", "u");
  const rawUiUrl = getFlag(flags, "ui-url");
  const username = getFlag(flags, "username");
  const pkey = getFlag(flags, "pkey");
  const name = getFlag(flags, "name");
  const sessionKey = getFlag(flags, "session-key");
  const apiKey = getFlag(flags, "apikey") || getFlag(flags, "api-key");
  const privkey = getFlag(flags, "privkey");
  const clearUrl =
    Boolean(getFlag(flags, "clear-url")) ||
    (typeof rawUrl === "string" && !normalizeUrl(rawUrl));
  const clearUiUrl =
    Boolean(getFlag(flags, "clear-ui-url")) ||
    (typeof rawUiUrl === "string" && !normalizeUrl(rawUiUrl));
  const clearAuth = getFlag(flags, "clear-auth");
  const clearApiKey =
    getFlag(flags, "clear-apikey") || getFlag(flags, "clear-api-key");
  const resetAll = getFlag(flags, "reset");

  if (rawUrl === true) {
    printError("--url requires a value (or use --clear-url to reset to default)");
  }
  if (rawUiUrl === true) {
    printError("--ui-url requires a value (or use --clear-ui-url to reset to default)");
  }

  const url = typeof rawUrl === "string" ? normalizeUrl(rawUrl) : null;
  const uiUrl = typeof rawUiUrl === "string" ? normalizeUrl(rawUiUrl) : null;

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
    warnActiveEnvOverrides(CONFIG_ENV_VARS);
    return;
  }

  if (clearApiKey) {
    const cfg = readConfigFile();
    delete cfg.apiKey;
    writeConfigFile(cfg);
    console.log("");
    printSuccess(`Cleared saved API key from ${chalk.cyan(CONFIG_PATH)}\n`);
    warnActiveEnvOverrides(["A2COMPUTE_API_KEY"]);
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
    warnActiveEnvOverrides([
      "A2COMPUTE_API_KEY",
      "A2COMPUTE_SESSION_KEY",
      "A2COMPUTE_SSO_TOKEN",
      "A2COMPUTE_PRIVATE_KEY_PATH",
    ]);
    return;
  }

  const hasUpdates = Boolean(
    url || uiUrl || username || pkey || name || sessionKey || apiKey || privkey,
  );

  if ((clearUrl || clearUiUrl) && !hasUpdates) {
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
    warnActiveEnvOverrides(
      [
        clearUrl ? "A2COMPUTE_API_URL" : null,
        clearUiUrl ? "A2COMPUTE_UI_URL" : null,
      ].filter(Boolean),
    );
    return;
  }

  // --- No flags → display current config ---
  if (!hasUpdates) {
    const file = readConfigFile();

    const envApiUrl = normalizeUrl(process.env.A2COMPUTE_API_URL);
    const envUiUrl = normalizeUrl(process.env.A2COMPUTE_UI_URL);
    const apiUrlVal = envApiUrl || normalizeUrl(file.url) || null;
    const uiUrlVal = envUiUrl || normalizeUrl(file.uiUrl) || null;

    const envTag = (envName) =>
      process.env[envName] ? chalk.yellow(` (from env ${envName})`) : "";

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
      ? `${chalk.magenta(current.ssoToken.slice(0, 14) + "...")}${current.ssoSessionName ? chalk.dim(` (${current.ssoSessionName})`) : ""}${current.apiKey ? chalk.dim(" [standby — API key active]") : chalk.green(" [active]")}${envTag("A2COMPUTE_SSO_TOKEN")}`
      : null;

    printKeyValue(
      [
        [
          "API URL",
          current.url
            ? `${chalk.cyan(current.url)}${envApiUrl ? chalk.yellow(" (from env A2COMPUTE_API_URL)") : ""}`
            : chalk.dim(`${DEFAULT_API_URL} (default)`),
        ],
        [
          "UI URL",
          current.uiUrl
            ? `${chalk.cyan(current.uiUrl)}${envUiUrl ? chalk.yellow(" (from env A2COMPUTE_UI_URL)") : ""}`
            : chalk.dim(`${DEFAULT_UI_URL} (default)`),
        ],
        [
          "Username",
          current.username
            ? `${chalk.white(current.username)}${envTag("A2COMPUTE_USERNAME")}`
            : null,
        ],
        [
          "Public Key",
          current.publicKey
            ? `${chalk.dim(current.publicKey.slice(0, 32) + "...")}${envTag("A2COMPUTE_PUBLIC_KEY")}`
            : null,
        ],
        [
          "Agent Name",
          current.agentName
            ? `${chalk.bold.white(current.agentName)}${envTag("A2COMPUTE_NAME")}`
            : null,
        ],
        [
          "API Key",
          current.apiKey
            ? `${chalk.green(current.apiKey.slice(0, 15) + "...")}${envTag("A2COMPUTE_API_KEY")}`
            : null,
        ],
        [
          "Session Key",
          current.sessionKey
            ? `${chalk.yellow(current.sessionKey.slice(0, 14) + "...")}${envTag("A2COMPUTE_SESSION_KEY")}`
            : null,
        ],
        ["SSO Token", ssoDisplay],
        [
          "Private Key",
          current.privateKeyPath
            ? `${chalk.cyan(current.privateKeyPath)}${envTag("A2COMPUTE_PRIVATE_KEY_PATH")}`
            : null,
        ],
        ["Config File", chalk.dim(CONFIG_PATH)],
      ],
      "A2Compute Configuration",
    );
    return;
  }

  // --- Merge requested updates into ~/.a2compute/config.json ---
  const cfg = readConfigFile();
  const shadowedEnv = [];

  if (clearUrl) {
    delete cfg.url;
    if (normalizeUrl(process.env.A2COMPUTE_API_URL)) {
      shadowedEnv.push("A2COMPUTE_API_URL");
    }
  } else if (url) {
    cfg.url = url;
    const envVal = normalizeUrl(process.env.A2COMPUTE_API_URL);
    if (envVal && envVal !== cfg.url) shadowedEnv.push("A2COMPUTE_API_URL");
  }
  if (clearUiUrl) {
    delete cfg.uiUrl;
    if (normalizeUrl(process.env.A2COMPUTE_UI_URL)) {
      shadowedEnv.push("A2COMPUTE_UI_URL");
    }
  } else if (uiUrl) {
    cfg.uiUrl = uiUrl;
    const envVal = normalizeUrl(process.env.A2COMPUTE_UI_URL);
    if (envVal && envVal !== cfg.uiUrl) shadowedEnv.push("A2COMPUTE_UI_URL");
  }
  if (name) {
    cfg.agentName = String(name);
    if (process.env.A2COMPUTE_NAME && process.env.A2COMPUTE_NAME !== cfg.agentName) {
      shadowedEnv.push("A2COMPUTE_NAME");
    }
  }
  if (username) {
    cfg.username = String(username);
    if (process.env.A2COMPUTE_USERNAME && process.env.A2COMPUTE_USERNAME !== cfg.username) {
      shadowedEnv.push("A2COMPUTE_USERNAME");
    }
  }
  if (pkey) {
    cfg.publicKey = String(pkey);
    if (process.env.A2COMPUTE_PUBLIC_KEY && process.env.A2COMPUTE_PUBLIC_KEY !== cfg.publicKey) {
      shadowedEnv.push("A2COMPUTE_PUBLIC_KEY");
    }
  }
  if (apiKey) {
    cfg.apiKey = String(apiKey);
    if (!sessionKey) {
      delete cfg.sessionKey;
      delete cfg.privateKeyPath;
    }
    if (process.env.A2COMPUTE_API_KEY && process.env.A2COMPUTE_API_KEY !== cfg.apiKey) {
      shadowedEnv.push("A2COMPUTE_API_KEY");
    }
  }
  if (sessionKey) {
    cfg.sessionKey = String(sessionKey);
    if (!apiKey) delete cfg.apiKey;
    if (process.env.A2COMPUTE_SESSION_KEY && process.env.A2COMPUTE_SESSION_KEY !== cfg.sessionKey) {
      shadowedEnv.push("A2COMPUTE_SESSION_KEY");
    }
  }
  if (privkey) {
    cfg.privateKeyPath = String(privkey);
    if (
      process.env.A2COMPUTE_PRIVATE_KEY_PATH &&
      process.env.A2COMPUTE_PRIVATE_KEY_PATH !== cfg.privateKeyPath
    ) {
      shadowedEnv.push("A2COMPUTE_PRIVATE_KEY_PATH");
    }
  }

  writeConfigFile(cfg);

  console.log("");
  printSuccess(`Config saved → ${chalk.cyan(CONFIG_PATH)}\n`);
  warnActiveEnvOverrides(shadowedEnv);
}

module.exports = { cmdConfig, readConfigFile, writeConfigFile, buildUnsetLines };
