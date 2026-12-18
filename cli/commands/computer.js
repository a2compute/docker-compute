/**
 * Computer GUI automation commands.
 * All subcommands talk to the /api/v1/computers/:id/* endpoints in vncAPI.
 * Each subcommand has its own dedicated flags — none are shared between subcommands.
 */

const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printError } = require("../lib/display");
const { chalk, withSpinner } = require("../lib/ui");

// --- Helpers ---

/**
 * Resolves `--name` / `-n` from flags and exits with an error if missing.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags object.
 * @returns {string} Resolved container name or ID.
 */
function requireName(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");
  return name;
}

/**
 * Prints a concise summary line for a completed computer GUI automation action.
 *
 * @param {object} data - Action payload returned in the API response's `data` field.
 */
function printAction(data) {
  const parts = [data.action || "done", `id=${data.computerId}`];
  if (data.x !== undefined) parts.push(`x=${data.x}`, `y=${data.y}`);
  if (data.button) parts.push(`button=${data.button}`);
  if (data.text) parts.push(`text=${JSON.stringify(data.text)}`);
  if (data.key) parts.push(`key=${data.key}`);
  if (data.direction)
    parts.push(`direction=${data.direction}`, `amount=${data.amount}`);
  if (data.startX !== undefined)
    parts.push(
      `from=(${data.startX},${data.startY})`,
      `to=(${data.endX},${data.endY})`,
    );
  console.log(parts.join("  "));
}

// --- Subcommand implementations ---

/**
 * Captures a screenshot of the container desktop via `GET /api/v1/computers/:id/screenshot` and prints its image URL.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the screenshot URL has been printed.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.screenshot({ name: "desktop-1" });
 * ```
 */
async function cmdComputerScreenshot(flags) {
  const name = requireName(flags);
  const data = await withSpinner(`Capturing screenshot of "${name}"...`, () =>
    apiCall("GET", `/api/v1/computers/${name}/screenshot`),
  );
  if (!data.success) printError(data.message || "Screenshot failed");
  console.log(chalk.cyan(data.data.image));
}

/**
 * Performs a mouse click at `(x, y)` inside the container desktop via `POST /api/v1/computers/:id/click`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--x`, `--y`, optional `--button`/`-b`).
 * @returns {Promise<void>} Resolves once the click action completes.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.click({ name: "desktop-1", x: "500", y: "300", button: "left" });
 * ```
 */
async function cmdComputerClick(flags) {
  const name = requireName(flags);
  const x = getFlag(flags, "x");
  const y = getFlag(flags, "y");
  const button = getFlag(flags, "button", "b") || "left";
  if (x === undefined) printError("--x is required");
  if (y === undefined) printError("--y is required");
  const data = await apiCall("POST", `/api/v1/computers/${name}/click`, {
    x: Number(x),
    y: Number(y),
    button,
  });
  if (!data.success) printError(data.message || "Click failed");
  printAction(data.data);
}

/**
 * Moves the mouse cursor to `(x, y)` inside the container desktop via `POST /api/v1/computers/:id/mousemove`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--x`, `--y`).
 * @returns {Promise<void>} Resolves once the mouse move completes.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.move({ name: "desktop-1", x: "640", y: "360" });
 * ```
 */
async function cmdComputerMove(flags) {
  const name = requireName(flags);
  const x = getFlag(flags, "x");
  const y = getFlag(flags, "y");
  if (x === undefined) printError("--x is required");
  if (y === undefined) printError("--y is required");
  const data = await apiCall("POST", `/api/v1/computers/${name}/mousemove`, {
    x: Number(x),
    y: Number(y),
  });
  if (!data.success) printError(data.message || "Move failed");
  printAction(data.data);
}

/**
 * Presses and holds a mouse button inside the container desktop via `POST /api/v1/computers/:id/mousedown`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, optional `--x`, `--y`, `--button`/`-b`).
 * @returns {Promise<void>} Resolves once the mousedown action completes.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.mousedown({ name: "desktop-1", x: "200", y: "150", button: "left" });
 * ```
 */
async function cmdComputerMouseDown(flags) {
  const name = requireName(flags);
  const x = getFlag(flags, "x");
  const y = getFlag(flags, "y");
  const button = getFlag(flags, "button", "b") || "left";
  const body = { button };
  if (x !== undefined) {
    body.x = Number(x);
    body.y = Number(y);
  }
  const data = await apiCall(
    "POST",
    `/api/v1/computers/${name}/mousedown`,
    body,
  );
  if (!data.success) printError(data.message || "Mousedown failed");
  printAction(data.data);
}

/**
 * Releases a mouse button inside the container desktop via `POST /api/v1/computers/:id/mouseup`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, optional `--x`, `--y`, `--button`/`-b`).
 * @returns {Promise<void>} Resolves once the mouseup action completes.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.mouseup({ name: "desktop-1", x: "200", y: "150", button: "left" });
 * ```
 */
async function cmdComputerMouseUp(flags) {
  const name = requireName(flags);
  const x = getFlag(flags, "x");
  const y = getFlag(flags, "y");
  const button = getFlag(flags, "button", "b") || "left";
  const body = { button };
  if (x !== undefined) {
    body.x = Number(x);
    body.y = Number(y);
  }
  const data = await apiCall("POST", `/api/v1/computers/${name}/mouseup`, body);
  if (!data.success) printError(data.message || "Mouseup failed");
  printAction(data.data);
}

/**
 * Types a text string into the focused window inside the container desktop via `POST /api/v1/computers/:id/type`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--text`/`-T`).
 * @returns {Promise<void>} Resolves once typing completes.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.type({ name: "desktop-1", text: "Hello world" });
 * ```
 */
async function cmdComputerType(flags) {
  const name = requireName(flags);
  const text = getFlag(flags, "text", "T");
  if (text === undefined) printError("--text is required");
  const data = await apiCall("POST", `/api/v1/computers/${name}/type`, {
    text: String(text),
  });
  if (!data.success) printError(data.message || "Type failed");
  printAction(data.data);
}

/**
 * Sends a key press or key combination inside the container desktop via `POST /api/v1/computers/:id/key`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--key`/`-k`, e.g. `'Return'` or `'ctrl+c'`).
 * @returns {Promise<void>} Resolves once the key press completes.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.key({ name: "desktop-1", key: "ctrl+c" });
 * ```
 */
async function cmdComputerKey(flags) {
  const name = requireName(flags);
  const key = getFlag(flags, "key", "k");
  if (!key) printError("--key is required (e.g. --key Return, --key ctrl+c)");
  const data = await apiCall("POST", `/api/v1/computers/${name}/key`, {
    key: String(key),
  });
  if (!data.success) printError(data.message || "Key failed");
  printAction(data.data);
}

/**
 * Scrolls the mouse wheel at `(x, y)` inside the container desktop via `POST /api/v1/computers/:id/scroll`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, optional `--x`, `--y`, `--direction`/`-d`, `--amount`/`-a`).
 * @returns {Promise<void>} Resolves once the scroll action completes.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.scroll({ name: "desktop-1", x: "400", y: "400", direction: "down", amount: "3" });
 * ```
 */
async function cmdComputerScroll(flags) {
  const name = requireName(flags);
  const x = Number(getFlag(flags, "x") || 0);
  const y = Number(getFlag(flags, "y") || 0);
  const direction = getFlag(flags, "direction", "d") || "down";
  const amount = Number(getFlag(flags, "amount", "a") || 1);
  const data = await apiCall("POST", `/api/v1/computers/${name}/scroll`, {
    x,
    y,
    direction,
    amount,
  });
  if (!data.success) printError(data.message || "Scroll failed");
  printAction(data.data);
}

/**
 * Drags the mouse from `(sx, sy)` to `(ex, ey)` inside the container desktop via `POST /api/v1/computers/:id/drag`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--sx`, `--sy`, `--ex`, `--ey`, optional `--button`/`-b`).
 * @returns {Promise<void>} Resolves once the drag operation completes.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.drag({ name: "desktop-1", sx: "100", sy: "100", ex: "400", ey: "300" });
 * ```
 */
async function cmdComputerDrag(flags) {
  const name = requireName(flags);
  const sx = getFlag(flags, "sx");
  const sy = getFlag(flags, "sy");
  const ex = getFlag(flags, "ex");
  const ey = getFlag(flags, "ey");
  const button = getFlag(flags, "button", "b") || "left";
  if (sx === undefined) printError("--sx (start X) is required");
  if (sy === undefined) printError("--sy (start Y) is required");
  if (ex === undefined) printError("--ex (end X) is required");
  if (ey === undefined) printError("--ey (end Y) is required");
  const data = await apiCall("POST", `/api/v1/computers/${name}/drag`, {
    startX: Number(sx),
    startY: Number(sy),
    endX: Number(ex),
    endY: Number(ey),
    button,
  });
  if (!data.success) printError(data.message || "Drag failed");
  printAction(data.data);
}

/**
 * Executes a bash command inside the container's X11 desktop session via `POST /api/v1/computers/:id/bash`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--cmd`/`-C`).
 * @returns {Promise<void>} Resolves once the command finishes and its output is written.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.bash({ name: "desktop-1", cmd: "echo $DISPLAY" });
 * ```
 */
async function cmdComputerBash(flags) {
  const name = requireName(flags);
  const cmd = getFlag(flags, "cmd", "C");
  if (!cmd) printError("--cmd is required");
  const data = await withSpinner(`Running bash on "${name}"...`, () =>
    apiCall("POST", `/api/v1/computers/${name}/bash`, {
      command: String(cmd),
    }),
  );
  if (!data.success && !data.data) printError(data.message || "Bash failed");
  const result = data.data || {};
  if (result.output) process.stdout.write(result.output + "\n");
  if (!result.success) process.exit(result.exitCode || 1);
}

/**
 * Executes a Python 3 snippet inside the container via `POST /api/v1/computers/:id/python`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--code`).
 * @returns {Promise<void>} Resolves once the Python execution finishes and output is written.
 * @example
 * ```js
 * await COMPUTER_COMMANDS.python({ name: "desktop-1", code: "print(1 + 1)" });
 * ```
 */
async function cmdComputerPython(flags) {
  const name = requireName(flags);
  const code = getFlag(flags, "code");
  if (!code) printError("--code is required");
  const data = await withSpinner(`Running Python on "${name}"...`, () =>
    apiCall("POST", `/api/v1/computers/${name}/python`, {
      code: String(code),
    }),
  );
  if (!data.success && !data.data) printError(data.message || "Python failed");
  const result = data.data || {};
  if (result.output) process.stdout.write(result.output + "\n");
  if (!result.success) process.exit(result.exitCode || 1);
}

/** Dispatch table for `a2compute computer <subcommand>` */
const COMPUTER_COMMANDS = {
  screenshot: cmdComputerScreenshot,
  click: cmdComputerClick,
  move: cmdComputerMove,
  mousedown: cmdComputerMouseDown,
  mouseup: cmdComputerMouseUp,
  type: cmdComputerType,
  key: cmdComputerKey,
  scroll: cmdComputerScroll,
  drag: cmdComputerDrag,
  bash: cmdComputerBash,
  python: cmdComputerPython,
};

module.exports = { COMPUTER_COMMANDS };
