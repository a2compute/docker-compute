/**
 * auth command — account authentication, identity inspection, and API key management.
 *
 * Usage:
 *   a2compute login [--sso] [--username <user|email>] [--password <pw>] [--url <url>]
 *   a2compute logout
 *   a2compute whoami
 *   a2compute apikey list
 *   a2compute apikey create --name <label> [--expires <days>]
 *   a2compute apikey revoke --id <keyId>
 */

"use strict";

const os = require("os");
const { spawn } = require("child_process");
const readline = require("readline");
const { apiCall, apiCallRaw } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printError, printTable } = require("../lib/display");
const {
  chalk,
  startSpinner,
  withSpinner,
  printSuccess,
  printInfo,
  printKeyValue,
} = require("../lib/ui");
const { readConfigFile, writeConfigFile } = require("./config");
const { DEFAULT_API_URL, normalizeUrl } = require("../config");

/**
 * Maps the current operating system platform identifier to a human-readable device type label.
 *
 * @returns {string} Platform label such as `'Windows'`, `'macOS'`, `'Linux'`, or `'Android'`.
 */
function detectDeviceType() {
  switch (os.platform()) {
    case "win32":
      return "Windows";
    case "darwin":
      return "macOS";
    case "linux":
      return "Linux";
    case "android":
      return "Android";
    default:
      return os.platform() || "Other";
  }
}

/**
 * Attempts to open a URL in the user's default system web browser.
 * Respects the `A2COMPUTE_NO_BROWSER` environment variable.
 *
 * @param {string} url - URL to open in the default browser.
 * @returns {boolean} True if the browser launch command was spawned, false otherwise.
 */
function openBrowserUrl(url) {
  const envDisable = String(process.env.A2COMPUTE_NO_BROWSER || "").toLowerCase();
  if (envDisable === "1" || envDisable === "true") return false;
  try {
    let child;
    if (process.platform === "win32") {
      child = spawn("cmd", ["/c", "start", "", url], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
    } else if (process.platform === "darwin") {
      child = spawn("open", [url], {
        detached: true,
        stdio: "ignore",
      });
    } else {
      child = spawn("xdg-open", [url], {
        detached: true,
        stdio: "ignore",
      });
    }
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * Delays execution for the specified number of milliseconds.
 *
 * @param {number} ms - Wait duration in milliseconds.
 * @returns {Promise<void>} Resolves after the timeout expires.
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Prompts the user for a single line of input on stdin, optionally masking echoed input for passwords.
 *
 * @param {string} question - Prompt string written to stdout.
 * @param {boolean} [hidden=false] - Whether to hide typed characters (used for password prompts on TTYs).
 * @returns {Promise<string>} Resolves with the user's entered line.
 */
function promptLine(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    if (!hidden || !process.stdin.isTTY) {
      rl.question(question, (ans) => {
        rl.close();
        resolve(ans);
      });
      return;
    }

    // Mute echoed characters while preserving Enter/Backspace feedback on TTY
    const origWrite = rl._writeToOutput;
    rl._writeToOutput = function _writeToOutput(str) {
      if (str.includes(question) || str === "\n" || str === "\r\n") {
        origWrite.call(rl, str);
      }
    };
    rl.question(question, (ans) => {
      process.stdout.write("\n");
      rl.close();
      resolve(ans);
    });
  });
}

/**
 * Runs the browser Single Sign-On flow (`a2compute login --sso` or `a2compute config --sso`).
 * Opens the dashboard SSO approval page, polls until approved/denied/expired, and persists the long-lived token.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--url`, `--ui-url`, `--name`, `--device-type`, `--no-browser`).
 * @returns {Promise<void>} Resolves once SSO authentication succeeds and config is saved.
 * @example
 * ```js
 * await cmdLoginSso({ sso: true, name: "workstation" });
 * ```
 */
async function cmdLoginSso(flags) {
  const urlFlag = getFlag(flags, "url", "u");
  const uiUrlFlag = getFlag(flags, "ui-url");
  const nameFlag = getFlag(flags, "name", "n");
  const deviceFlag = getFlag(flags, "device-type");
  const noBrowser = Boolean(getFlag(flags, "no-browser"));

  let cfg = readConfigFile();
  let cfgChanged = false;
  if (urlFlag) {
    const clean = normalizeUrl(urlFlag);
    if (clean) {
      cfg.url = clean;
      cfgChanged = true;
    }
  }
  if (uiUrlFlag) {
    const cleanUi = normalizeUrl(uiUrlFlag);
    if (cleanUi) {
      cfg.uiUrl = cleanUi;
      cfgChanged = true;
    }
  }
  if (cfgChanged) {
    writeConfigFile(cfg);
  }

  const baseUrl =
    normalizeUrl(urlFlag) ||
    normalizeUrl(process.env.A2COMPUTE_API_URL) ||
    normalizeUrl(cfg.url) ||
    DEFAULT_API_URL;

  const resolvedUiUrl =
    normalizeUrl(uiUrlFlag) ||
    normalizeUrl(process.env.A2COMPUTE_UI_URL) ||
    normalizeUrl(cfg.uiUrl) ||
    null;

  const deviceType = deviceFlag ? String(deviceFlag) : detectDeviceType();
  const defaultName = `${os.hostname() || deviceType} CLI`;
  const sessionName = nameFlag ? String(nameFlag).trim() : defaultName;

  const startData = await withSpinner("Initiating browser Single Sign-On...", () =>
    apiCallRaw("POST", `${baseUrl}/api/auth/sso/start`, {
      name: sessionName,
      deviceType,
      ...(resolvedUiUrl ? { uiUrl: resolvedUiUrl } : {}),
    }),
  );

  if (!startData.success) {
    printError(startData.error || "Failed to initiate Single Sign-On.");
  }

  const { requestId, pollSecret, userCode, verifyUrl, expiresAt } = startData;

  printKeyValue(
    [
      ["Verification Code", chalk.bold.yellow(userCode)],
      ["Session Name", chalk.bold.white(startData.sessionName || sessionName)],
      ["Device Type", chalk.cyan(startData.deviceType || deviceType)],
      ["Approval URL", chalk.underline.cyan(verifyUrl)],
    ],
    "Browser Single Sign-On",
  );

  const opened = !noBrowser && openBrowserUrl(verifyUrl);
  if (opened) {
    printInfo("Opened your browser to approve this CLI sign-on.");
  } else {
    printInfo(`Open this link in your browser to approve sign-on: ${chalk.underline.cyan(verifyUrl)}`);
  }
  console.log("");

  const spinner = startSpinner(
    `Waiting for browser approval (code: ${chalk.bold.yellow(userCode)})...`,
  );

  const onSigInt = () => {
    spinner.stop();
    console.log(`\n  ${chalk.yellow("Single Sign-On cancelled.")}\n`);
    process.exit(130);
  };
  process.once("SIGINT", onSigInt);

  const deadline = expiresAt ? new Date(expiresAt).getTime() : Date.now() + 10 * 60 * 1000;
  let pollResult = null;

  try {
    while (Date.now() < deadline + 5000) {
      await sleep(1500);
      let res;
      try {
        res = await apiCallRaw(
          "GET",
          `${baseUrl}/api/auth/sso/poll/${encodeURIComponent(requestId)}`,
          null,
          { "x-sso-poll-secret": pollSecret },
        );
      } catch {
        continue;
      }

      if (!res.success) {
        spinner.fail("Single Sign-On failed.");
        printError(res.error || "Failed while checking SSO approval status.");
      }

      if (res.status === "pending") continue;

      if (res.status === "approved" && res.token) {
        pollResult = res;
        spinner.succeed("Browser Single Sign-On approved.");
        break;
      }

      if (res.status === "denied") {
        spinner.fail("Single Sign-On denied.");
        printError("Sign-on request was denied in the browser.");
      }

      if (res.status === "expired") {
        spinner.fail("Single Sign-On expired.");
        printError("Sign-on request expired. Run 'a2compute login --sso' to try again.");
      }

      spinner.fail("Single Sign-On request is no longer available.");
      printError("Sign-on request was already consumed or invalidated.");
    }
  } finally {
    process.removeListener("SIGINT", onSigInt);
  }

  if (!pollResult) {
    spinner.fail("Timed out waiting for browser approval.");
    printError("Sign-on request timed out. Run 'a2compute login --sso' to try again.");
  }

  cfg = readConfigFile();
  const hadSavedApiKey = Boolean(cfg.apiKey);
  if (urlFlag) {
    const clean = normalizeUrl(urlFlag);
    if (clean) cfg.url = clean;
  }
  cfg.ssoToken = pollResult.token;
  cfg.ssoSessionName = pollResult.sessionName || sessionName;
  if (pollResult.sessionId) cfg.ssoSessionId = pollResult.sessionId;
  if (pollResult.user?.username) {
    cfg.username = pollResult.user.username;
    cfg.agentName = pollResult.user.username;
  }
  delete cfg.sessionKey;
  delete cfg.apiKey;
  delete cfg.privateKeyPath;
  writeConfigFile(cfg);

  console.log("");
  const whoLabel = pollResult.user
    ? `${chalk.bold.white(pollResult.user.displayName || pollResult.user.username)} ${chalk.cyan(`(@${pollResult.user.username})`)}`
    : chalk.bold.white(cfg.username || "your account");
  printSuccess(`Signed in via SSO as ${whoLabel}`);
  console.log(
    `    ${chalk.dim("Session:")} ${chalk.white(cfg.ssoSessionName)} ${chalk.dim(`(${pollResult.deviceType || deviceType})`)}`,
  );
  if (pollResult.expiresAt) {
    console.log(
      `    ${chalk.dim("Valid until:")} ${chalk.white(pollResult.expiresAt.slice(0, 10))}`,
    );
  }
  console.log(`    ${chalk.dim("Long-lived SSO token saved to ~/.a2compute/config.json")}`);
  if (hadSavedApiKey) {
    printInfo("Replaced previously saved API key in ~/.a2compute/config.json with this SSO session.");
  }
  if (process.env.A2COMPUTE_API_KEY) {
    console.log("");
    printInfo(
      `Environment variable ${chalk.cyan("A2COMPUTE_API_KEY")} is set and takes precedence over SSO. Unset it to use this SSO token instead.`,
    );
  }
  console.log("");
}

/**
 * Authenticates via browser SSO (`--sso`) or username/email + password and persists session credentials.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--sso`, `--url`, `--username`, `--email`, `--password`).
 * @returns {Promise<void>} Resolves once sign-in completes and credentials are written to config.
 * @example
 * ```js
 * await cmdLogin({ username: "alice", password: "secret" });
 * ```
 */
async function cmdLogin(flags) {
  if (getFlag(flags, "sso")) {
    return cmdLoginSso(flags);
  }
  const urlFlag = getFlag(flags, "url", "u");
  let cfg = readConfigFile();
  if (urlFlag) {
    cfg.url = String(urlFlag).replace(/\/$/, "");
    writeConfigFile(cfg);
  }

  let identifier =
    getFlag(flags, "username") ||
    getFlag(flags, "email") ||
    getFlag(flags, "identifier");
  let password = getFlag(flags, "password", "p");

  if (!identifier) {
    identifier = (await promptLine(`  ${chalk.cyan("Username or email:")} `)).trim();
  }
  if (!password) {
    password = await promptLine(`  ${chalk.cyan("Password:")} `, true);
  }
  if (!identifier || !password) {
    printError("Username/email and password are required.");
  }

  const baseUrl = (
    process.env.A2COMPUTE_API_URL ||
    cfg.url ||
    "http://localhost:3813"
  ).replace(/\/$/, "");

  const data = await withSpinner(`Signing in as "${identifier}"...`, () =>
    apiCallRaw("POST", `${baseUrl}/api/auth/login`, {
      identifier,
      password,
    }),
  );

  if (!data.success) {
    printError(data.error || "Login failed.");
  }

  cfg = readConfigFile();
  if (urlFlag) {
    const clean = normalizeUrl(urlFlag);
    if (clean) cfg.url = clean;
  }
  cfg.sessionKey = data.sessionKey;
  cfg.username = data.user?.username || identifier;
  cfg.agentName = cfg.username;
  delete cfg.apiKey;
  delete cfg.privateKeyPath;
  writeConfigFile(cfg);

  console.log("");
  printSuccess(
    `Signed in as ${chalk.bold.white(data.user?.displayName || cfg.username)} ${chalk.cyan(`(@${cfg.username})`)}`,
  );
  console.log(`    ${chalk.dim("Session saved to ~/.a2compute/config.json")}\n`);
}

/**
 * Revokes saved session and SSO tokens on the server and clears them from local configuration.
 *
 * @returns {Promise<void>} Resolves once remote revocation and local cleanup finish.
 * @example
 * ```js
 * await cmdLogout();
 * ```
 */
async function cmdLogout() {
  const cfg = readConfigFile();
  const baseUrl = (
    process.env.A2COMPUTE_API_URL ||
    cfg.url ||
    "http://localhost:3813"
  ).replace(/\/$/, "");
  await withSpinner("Signing out...", async () => {
    const tokens = [cfg.sessionKey, cfg.ssoToken].filter(Boolean);
    if (tokens.length > 0) {
      for (const tok of tokens) {
        await apiCallRaw("POST", `${baseUrl}/api/auth/logout`, {}, {
          Authorization: `Bearer ${tok}`,
        }).catch(() => {});
      }
    } else {
      await apiCall("POST", "/api/auth/logout", {}).catch(() => {});
    }
  });
  delete cfg.sessionKey;
  delete cfg.ssoToken;
  delete cfg.ssoSessionName;
  delete cfg.ssoSessionId;
  writeConfigFile(cfg);
  console.log("");
  printSuccess("Signed out (local session and SSO tokens cleared).");
  if (cfg.apiKey) {
    printInfo(
      `A saved API key is still configured in ~/.a2compute/config.json. Run ${chalk.cyan("a2compute config --clear-apikey")} to remove it.`,
    );
  }
  console.log("");
}

/**
 * Queries the API and prints the active authenticated principal, account details, and auth method.
 *
 * @returns {Promise<void>} Resolves once identity details have been printed.
 * @example
 * ```js
 * await cmdWhoami();
 * ```
 */
async function cmdWhoami() {
  const data = await withSpinner("Verifying identity...", () =>
    apiCall("GET", "/api/auth/whoami"),
  );
  if (!data.success) printError(data.error || "Failed to verify identity.");
  const entries = [
    [
      "Principal",
      `${chalk.bold.white(data.principal?.name || "-")} ${chalk.dim(`(${data.principal?.kind || "-"})`)}`,
    ],
    ["Auth Method", chalk.cyan(data.principal?.authMethod || "-")],
  ];
  if (data.user) {
    entries.push([
      "Account",
      `${chalk.white(data.user.displayName)} ${chalk.cyan(`(@${data.user.username})`)}`,
    ]);
    entries.push(["Email", chalk.white(data.user.email)]);
  }
  printKeyValue(entries, "Active Identity");
}

/**
 * Creates a new account API key and displays the one-time raw secret value (`a2compute apikey create`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`, `--expires`).
 * @returns {Promise<void>} Resolves once the API key is created and displayed.
 * @example
 * ```js
 * await APIKEY_COMMANDS.create({ name: "CI Runner", expires: "90" });
 * ```
 */
async function cmdApiKeyCreate(flags) {
  const name = getFlag(flags, "name", "n") || "CLI Key";
  const expires = getFlag(flags, "expires");
  const body = { name };
  if (expires !== undefined) body.expiresInDays = parseInt(expires, 10);

  const data = await withSpinner(`Creating API key "${name}"...`, () =>
    apiCall("POST", "/api/auth/api-keys", body),
  );
  if (!data.success) printError(data.error || "Failed to create API key.");
  console.log("");
  printSuccess(
    `API key created: ${chalk.bold.white(`"${data.apiKey.name}"`)} ${chalk.dim(`(${data.apiKey.keyPrefix}...)`)}`,
  );
  console.log(`  ${chalk.yellow("Save this secret key now — it cannot be retrieved again:")}\n`);
  console.log(`    ${chalk.bold.cyan(data.rawKey)}\n`);
  console.log(`  ${chalk.dim("Configure your CLI with:")}\n`);
  console.log(`    ${chalk.white(`a2compute config --apikey ${data.rawKey}`)}\n`);
}

/**
 * Lists all API keys associated with the authenticated account (`a2compute apikey list`).
 *
 * @returns {Promise<void>} Resolves once the table of API keys has been printed.
 * @example
 * ```js
 * await APIKEY_COMMANDS.list();
 * ```
 */
async function cmdApiKeyList() {
  const data = await withSpinner("Fetching API keys...", () =>
    apiCall("GET", "/api/auth/api-keys"),
  );
  if (!data.success) printError(data.error || "Failed to list API keys.");
  const rows = (data.apiKeys || []).map((k) => ({
    id: k.id,
    name: k.name,
    prefix: k.keyPrefix,
    status: k.revokedAt ? "revoked" : k.active ? "active" : "expired",
    lastUsed: k.lastUsedAt ? k.lastUsedAt.slice(0, 19) : "never",
    created: k.createdAt.slice(0, 19),
  }));
  console.log("");
  printTable(rows, ["id", "name", "prefix", "status", "lastUsed", "created"]);
  console.log("");
}

/**
 * Revokes an account API key by its UUID (`a2compute apikey revoke --id <keyId>`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--id` or positional key ID).
 * @returns {Promise<void>} Resolves once the key has been revoked.
 * @example
 * ```js
 * await APIKEY_COMMANDS.revoke({ id: "key-uuid-123" });
 * ```
 */
async function cmdApiKeyRevoke(flags) {
  const id = getFlag(flags, "id") || flags._args[1];
  if (!id) printError("--id <keyId> is required");
  const data = await withSpinner(`Revoking API key ${id}...`, () =>
    apiCall("DELETE", `/api/auth/api-keys/${encodeURIComponent(id)}`),
  );
  if (!data.success) printError(data.error || "Failed to revoke API key.");
  console.log("");
  printSuccess(`${data.message || "API key revoked."}\n`);
}

const APIKEY_COMMANDS = {
  create: cmdApiKeyCreate,
  list: cmdApiKeyList,
  revoke: cmdApiKeyRevoke,
};

module.exports = {
  cmdLogin,
  cmdLoginSso,
  cmdLogout,
  cmdWhoami,
  APIKEY_COMMANDS,
};
