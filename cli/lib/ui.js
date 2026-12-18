/**
 * Shared terminal UI helpers for the A2Compute CLI.
 * Built on standard, battle-tested CommonJS packages:
 *   - chalk@4      (ANSI colors with automatic TTY / NO_COLOR detection)
 *   - ora@5        (rotating progress spinners on stderr with non-TTY fallback)
 *   - cli-table3   (Unicode box-drawing tables with ANSI-aware column sizing)
 */

"use strict";

const chalk = require("chalk");
const ora = require("ora");

let _activeSpinner = null;

/**
 * Semantic color palette for consistent CLI styling.
 */
const theme = {
  brand: (s) => chalk.bold.cyan(s),
  heading: (s) => chalk.bold.white(s),
  section: (s) => chalk.bold.cyan(s),
  label: (s) => chalk.dim(s),
  value: (s) => chalk.white(s),
  highlight: (s) => chalk.cyan(s),
  accent: (s) => chalk.magenta(s),
  success: (s) => chalk.green(s),
  warn: (s) => chalk.yellow(s),
  error: (s) => chalk.red(s),
  muted: (s) => chalk.gray(s),
  code: (s) => chalk.cyanBright(s),
  bold: (s) => chalk.bold(s),
};

/**
 * Creates and starts a rotating spinner on stderr (keeps stdout clean for pipes).
 * Automatically falls back cleanly in non-TTY / CI environments.
 *
 * @param {string} text - Initial status message displayed next to the spinner.
 * @returns {import('ora').Ora} Active Ora spinner instance.
 * @example
 * ```js
 * const spinner = startSpinner("Connecting...");
 * spinner.succeed("Connected");
 * ```
 */
function startSpinner(text) {
  stopActiveSpinner();
  const spinner = ora({
    text: chalk.cyan(text),
    spinner: "dots",
    color: "cyan",
    stream: process.stderr,
    discardStdin: false,
    isSilent: !process.stderr.isTTY,
  }).start();
  _activeSpinner = spinner;

  const clearRef = () => {
    if (_activeSpinner === spinner) _activeSpinner = null;
  };
  for (const method of ["stop", "succeed", "fail", "warn", "info"]) {
    const orig = spinner[method].bind(spinner);
    spinner[method] = (...args) => {
      clearRef();
      return orig(...args);
    };
  }
  return spinner;
}

/**
 * Stops any currently spinning indicator so stderr and stdout output never collide.
 *
 * @example
 * ```js
 * stopActiveSpinner();
 * ```
 */
function stopActiveSpinner() {
  if (_activeSpinner && _activeSpinner.isSpinning) {
    _activeSpinner.stop();
  }
  _activeSpinner = null;
}

/**
 * Runs an async task wrapped in a rotating progress spinner.
 *
 * @template T
 * @param {string} text - Loading message displayed while the task is pending.
 * @param {(spinner: import('ora').Ora) => Promise<T>} task - Async function to execute while spinning.
 * @param {object} [opts={}] - Optional completion message overrides.
 * @param {string | ((res: T) => string | null) | null} [opts.successText] - Message or formatter printed on success (stops silently if omitted/null).
 * @param {string} [opts.failText] - Custom failure message printed if the task rejects.
 * @returns {Promise<T>} Resolves with the return value of `task`.
 * @example
 * ```js
 * const data = await withSpinner("Fetching PCs...", () => apiCall("GET", "/api/containers"));
 * ```
 */
async function withSpinner(text, task, opts = {}) {
  const spinner = startSpinner(text);
  try {
    const result = await task(spinner);
    const sOpt = opts.successText;
    const resolvedSuccess = typeof sOpt === "function" ? sOpt(result) : sOpt;
    if (resolvedSuccess === null || resolvedSuccess === undefined) {
      spinner.stop();
    } else if (resolvedSuccess) {
      spinner.succeed(chalk.green(resolvedSuccess));
    } else {
      spinner.stop();
    }
    return result;
  } catch (err) {
    if (spinner.isSpinning) {
      spinner.fail(chalk.red(opts.failText || err.message || "Operation failed"));
    }
    throw err;
  }
}

/**
 * Prints a green success message prefixed with a checkmark.
 *
 * @param {string} message - Success message text to print.
 * @example
 * ```js
 * printSuccess("Container created.");
 * ```
 */
function printSuccess(message) {
  stopActiveSpinner();
  console.log(`  ${chalk.green("✔")} ${message}`);
}

/**
 * Prints a cyan informational message prefixed with an info icon.
 *
 * @param {string} message - Informational text to print.
 * @example
 * ```js
 * printInfo("Services are already running.");
 * ```
 */
function printInfo(message) {
  stopActiveSpinner();
  console.log(`  ${chalk.cyan("ℹ")} ${message}`);
}

/**
 * Prints a yellow warning message prefixed with a warning symbol.
 *
 * @param {string} message - Warning text to print.
 * @example
 * ```js
 * printWarn("Port 6080: not ready");
 * ```
 */
function printWarn(message) {
  stopActiveSpinner();
  console.log(`  ${chalk.yellow("⚠")} ${chalk.yellow(message)}`);
}

/**
 * Prints an aligned key-value summary block with an optional header title.
 *
 * @param {Array<[string, string | number | null | undefined]>} entries - Ordered list of `[label, value]` pairs (`undefined` values are skipped).
 * @param {string} [title] - Optional heading displayed above the key-value block.
 * @example
 * ```js
 * printKeyValue([["Name", "my-pc"], ["Port", 6080]], "Container Info");
 * ```
 */
function printKeyValue(entries, title) {
  stopActiveSpinner();
  const visible = entries.filter(([, v]) => v !== undefined);
  const maxKeyLen = visible.reduce((max, [k]) => Math.max(max, k.length), 0);

  console.log("");
  if (title) {
    console.log(`  ${chalk.bold.cyan(title)}`);
    console.log(`  ${chalk.dim("─".repeat(Math.max(title.length + 4, 38)))}`);
  }
  for (const [key, rawVal] of visible) {
    const paddedKey = key.padEnd(maxKeyLen);
    const val = rawVal === null || rawVal === "" ? chalk.dim("(not set)") : String(rawVal);
    console.log(`  ${chalk.dim(paddedKey)}  ${chalk.dim(":")} ${val}`);
  }
  console.log("");
}

/**
 * Formats well-known table cell values with subtle semantic ANSI colors based on column name.
 *
 * @param {string} col - Column key name (e.g. `'status'`, `'role'`, `'type'`, `'name'`).
 * @param {string | number | boolean | null | undefined} rawVal - Raw cell value to format.
 * @returns {string} ANSI-formatted cell string ready for `cli-table3`.
 * @example
 * ```js
 * const cell = formatCell("status", "running");
 * ```
 */
function formatCell(col, rawVal) {
  const val = rawVal === null || rawVal === undefined ? "-" : String(rawVal);
  const lower = val.toLowerCase();

  if (val === "-") return chalk.dim("-");

  if (col === "status") {
    if (lower === "running" || lower === "active" || lower === "ok") {
      return chalk.green(`● ${val}`);
    }
    if (lower === "paused" || lower === "pending" || lower === "restarting") {
      return chalk.yellow(`◐ ${val}`);
    }
    if (lower === "stopped" || lower === "exited" || lower === "dead") {
      return chalk.gray(`○ ${val}`);
    }
    if (lower === "revoked" || lower === "expired" || lower === "error") {
      return chalk.red(`✖ ${val}`);
    }
  }

  if (col === "isOwner") {
    if (lower === "owner") return chalk.green.bold("owner");
    if (lower.includes("collab")) return chalk.magenta(val);
  }

  if (col === "type") {
    if (lower === "desktop") return chalk.cyan(val);
    if (lower === "terminal") return chalk.yellow(val);
  }

  if (col === "role") {
    if (lower === "owner") return chalk.green.bold(val);
    if (lower === "operator") return chalk.blue(val);
    if (lower === "contributor") return chalk.cyan(val);
    if (lower === "viewer") return chalk.gray(val);
    return chalk.magenta(val);
  }

  if (col === "exit") {
    if (val === "0") return chalk.green("0");
    if (/^\d+$/.test(val)) return chalk.red(val);
  }

  if (col === "name") return chalk.bold.white(val);
  if (col === "#" || col === "uuid" || col === "id") return chalk.dim(val);

  return val;
}

module.exports = {
  chalk,
  theme,
  startSpinner,
  stopActiveSpinner,
  withSpinner,
  printSuccess,
  printInfo,
  printWarn,
  printKeyValue,
  formatCell,
};
