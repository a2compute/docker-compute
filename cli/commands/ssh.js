/**
 * SSH (interactive terminal) command.
 * Opens a raw-mode terminal session proxied through the vncAPI WebSocket endpoint.
 * Uses the 'tty' subprotocol expected by the ttyd service inside each container.
 */

const { apiWs } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printError } = require("../lib/display");
const { chalk, startSpinner } = require("../lib/ui");

/**
 * Opens an interactive raw-mode SSH terminal session over `WS /api/container/:name/ssh` (subprotocol `'tty'`).
 * Protocol frames match ttyd / TerminalPane.vue:
 * - Send `'0' + data` for stdin bytes
 * - Send `'1' + JSON` for terminal resize events `{ columns, rows }`
 * - Receive `'0' + data` for stdout bytes
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves after initializing the WebSocket session handlers.
 * @example
 * ```js
 * await cmdSsh({ name: "my-pc" });
 * ```
 */
async function cmdSsh(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");

  const spinner = startSpinner(`Connecting to "${name}" via SSH...`);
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
    // Switch stdin to raw mode so keystrokes are forwarded immediately
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }
    process.stdin.resume();
    process.stdin.setEncoding("utf8");

    // Send initial terminal size
    sendResize(ws);

    // Forward stdin to the remote
    process.stdin.on("data", (data) => {
      if (ws.readyState === ws.constructor.OPEN) {
        ws.send("0" + data);
      }
    });

    // Resize events
    process.stdout.on("resize", () => sendResize(ws));
  });

  ws.on("message", (raw) => {
    const msg = typeof raw === "string" ? raw : raw.toString("utf8");
    if (msg.startsWith("0")) {
      process.stdout.write(msg.slice(1));
    }
    // type '1' (resize ACK) and others are silently ignored
  });

  ws.on("close", () => {
    if (spinner.isSpinning) spinner.stop();
    restoreTerminal();
    process.exit(0);
  });

  process.on("SIGINT", () => {
    if (spinner.isSpinning) spinner.stop();
    restoreTerminal();
    ws.close();
    process.exit(0);
  });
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
 * Restores normal (non-raw) terminal stdin state when the SSH session ends or errors.
 */
function restoreTerminal() {
  if (process.stdin.isTTY && process.stdin.setRawMode) {
    try {
      process.stdin.setRawMode(false);
    } catch (_) {}
  }
  process.stdin.pause();
}

module.exports = { cmdSsh };
