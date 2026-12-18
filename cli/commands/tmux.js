/**
 * tmux subcommands: ssh, list.
 * Every subcommand checks (and auto-installs) tmux before running.
 */

const { apiCall, apiWs, apiStream } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printError } = require("../lib/display");
const { chalk, startSpinner, withSpinner, printSuccess, printInfo } = require("../lib/ui");

// --- Shared helpers ---

/**
 * Checks whether `tmux` is installed inside the container and automatically installs it via `apt-get` if missing.
 *
 * @param {string} name - Target container name or ID.
 * @returns {Promise<void>} Resolves once `tmux` is confirmed available in the container.
 */
async function ensureTmux(name) {
  const check = await withSpinner(`Checking tmux in "${name}"...`, () =>
    apiCall("POST", `/api/container/${name}/bash`, {
      command: "which tmux 2>/dev/null",
    }),
  );
  if (!check.stdout?.trim()) {
    printInfo(`tmux not found in "${name}" — installing tmux...`);
    await apiStream(
      "POST",
      `/api/container/${name}/streambash`,
      { command: "apt-get install -y tmux" },
      (msg) => {
        if (msg.type === "stdout") process.stdout.write(msg.chunk);
        if (msg.type === "stderr") process.stderr.write(msg.chunk);
      },
    );
    printSuccess("tmux installed successfully.");
  }
}

/**
 * Sends the current stdout terminal dimensions (`columns` and `rows`) to the remote ttyd WebSocket.
 *
 * @param {import('ws')} ws - Active tty WebSocket connection.
 */
function sendResize(ws) {
  if (ws.readyState !== ws.constructor.OPEN) return;
  const cols = process.stdout.columns || 80;
  const rows = process.stdout.rows || 24;
  ws.send("1" + JSON.stringify({ columns: cols, rows }));
}

/**
 * Restores normal (non-raw) terminal stdin state when the tmux SSH session closes or is interrupted.
 */
function restoreTerminal() {
  if (process.stdin.isTTY && process.stdin.setRawMode) {
    try {
      process.stdin.setRawMode(false);
    } catch (_) {}
  }
  process.stdin.pause();
}

// --- Subcommands ---

/**
 * Opens an interactive tmux session inside a container (`a2compute tmux ssh --name <container> [--session <session>]`),
 * attaching to the named session or creating it if it does not exist.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, optional `--session`/`-s`, defaults to `'main'`).
 * @returns {Promise<void>} Resolves after initializing the WebSocket tmux session handlers.
 * @example
 * ```js
 * await TMUX_COMMANDS.ssh({ name: "my-pc", session: "dev" });
 * ```
 */
async function cmdTmuxSsh(flags) {
  const name = getFlag(flags, "name", "n");
  const session = getFlag(flags, "session", "s") || "main";
  if (!name) printError("--name is required");

  await ensureTmux(name);

  const spinner = startSpinner(`Connecting to tmux session "${session}" in "${name}"...`);
  const ws = apiWs(`/api/container/${name}/ssh`, "tty");

  ws.on("error", (err) => {
    if (spinner.isSpinning) {
      spinner.fail(chalk.red(`Connection error: ${err.message}`));
    } else {
      console.error(chalk.red(`Connection error: ${err.message}`));
    }
    restoreTerminal();
    process.exit(1);
  });

  ws.on("open", () => {
    spinner.stop();
    if (process.stdin.isTTY) process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding("utf8");

    sendResize(ws);

    // Give the shell 200 ms to start, then attach/create the tmux session.
    // -A: attach if the session already exists, create it if not.
    setTimeout(() => {
      if (ws.readyState === ws.constructor.OPEN) {
        ws.send("0" + `tmux new-session -A -s ${session}\r`);
      }
    }, 200);

    process.stdin.on("data", (data) => {
      if (ws.readyState === ws.constructor.OPEN) ws.send("0" + data);
    });

    process.stdout.on("resize", () => sendResize(ws));
  });

  ws.on("message", (raw) => {
    const msg = typeof raw === "string" ? raw : raw.toString("utf8");
    if (msg.startsWith("0")) process.stdout.write(msg.slice(1));
  });

  ws.on("close", () => {
    restoreTerminal();
    process.exit(0);
  });

  process.on("SIGINT", () => {
    restoreTerminal();
    ws.close();
    process.exit(0);
  });
}

/**
 * Lists all active tmux sessions inside a container (`a2compute tmux list --name <container>`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the tmux session listing has been written to stdout.
 * @example
 * ```js
 * await TMUX_COMMANDS.list({ name: "my-pc" });
 * ```
 */
async function cmdTmuxList(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");

  await ensureTmux(name);

  const data = await withSpinner(`Listing tmux sessions in "${name}"...`, () =>
    apiCall("POST", `/api/container/${name}/bash`, {
      command: 'tmux ls 2>/dev/null || echo "no sessions"',
    }),
  );
  process.stdout.write((data.stdout || "").trim() + "\n");
}

const TMUX_COMMANDS = {
  ssh: cmdTmuxSsh,
  list: cmdTmuxList,
};

module.exports = { TMUX_COMMANDS };
