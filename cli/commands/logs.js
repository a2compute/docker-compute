/**
 * Log tailing commands.
 *
 * Usage:
 *   a2compute logs api   — tail logs/api.log
 *   a2compute logs ui    — tail logs/ui.log
 *
 * Prints the last 50 lines of the log file, then streams new output live.
 * Press Ctrl+C to exit.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { paths } = require("a2compute-core");

const LOG_FILES = {
  api: path.join(paths.LOGS_DIR, "api.log"),
  ui: path.join(paths.LOGS_DIR, "ui.log"),
};

const TAIL_LINES = 50;
const POLL_INTERVAL_MS = 250;

/**
 * Reads the last N lines from a file without loading the entire file into memory.
 * Falls back to reading the full file for small files.
 *
 * @param {string} filePath - Absolute path to the log file to read.
 * @param {number} n - Number of trailing lines to return.
 * @returns {string} Trailing lines joined by newline characters.
 */
function readLastLines(filePath, n) {
  const stat = fs.statSync(filePath);
  if (stat.size === 0) return "";

  // Read from the end, expanding the chunk until we have enough newlines
  let chunkSize = Math.min(stat.size, n * 200); // rough estimate: 200 chars/line
  let text = "";

  while (true) {
    const buf = Buffer.allocUnsafe(chunkSize);
    const fd = fs.openSync(filePath, "r");
    const bytesRead = fs.readSync(fd, buf, 0, chunkSize, stat.size - chunkSize);
    fs.closeSync(fd);
    text = buf.slice(0, bytesRead).toString("utf8");

    const lineCount = (text.match(/\n/g) || []).length;
    if (lineCount >= n || chunkSize >= stat.size) break;

    // Not enough lines yet — double the chunk and retry
    chunkSize = Math.min(chunkSize * 2, stat.size);
  }

  const lines = text.split("\n");
  // Drop an incomplete first line (we may have started mid-line)
  const start = chunkSize < stat.size ? 1 : 0;
  return lines.slice(start).slice(-n).join("\n");
}

/**
 * Tails a service log file: prints the last `TAIL_LINES` lines, then streams newly appended bytes live until `SIGINT`.
 *
 * @param {"api" | "ui"} service - Service log target (`'api'` or `'ui'`).
 * @returns {Promise<void>} Resolves after setting up the file watcher (process remains active until Ctrl+C).
 * @example
 * ```js
 * await LOGS_COMMANDS.api();
 * ```
 */
async function cmdLogs(service) {
  const logFile = LOG_FILES[service];

  if (!logFile) {
    console.error(`error: unknown service "${service}" — use api or ui`);
    process.exit(1);
  }

  const label = service.toUpperCase();

  if (!fs.existsSync(logFile)) {
    console.log(
      `\n  ${label} log file does not exist yet.\n  Start the service first:  a2compute app start\n`,
    );
    process.exit(0);
  }

  // Print last N lines of existing content
  const existing = readLastLines(logFile, TAIL_LINES);
  if (existing.trim()) {
    process.stdout.write(existing);
    if (!existing.endsWith("\n")) process.stdout.write("\n");
  }

  // Stream new content as it is appended
  let lastSize = fs.statSync(logFile).size;

  fs.watchFile(
    logFile,
    { interval: POLL_INTERVAL_MS, persistent: true },
    (curr) => {
      if (curr.size > lastSize) {
        const fd = fs.openSync(logFile, "r");
        const buf = Buffer.allocUnsafe(curr.size - lastSize);
        fs.readSync(fd, buf, 0, buf.length, lastSize);
        fs.closeSync(fd);
        lastSize = curr.size;
        process.stdout.write(buf.toString("utf8"));
      } else if (curr.size < lastSize) {
        // Log was rotated / truncated — reset position
        lastSize = curr.size;
      }
    },
  );

  // Keep the process alive until Ctrl+C
  process.on("SIGINT", () => {
    fs.unwatchFile(logFile);
    process.stdout.write("\n");
    process.exit(0);
  });
}

/**
 * Clears (truncates to zero bytes) one or both local service log files.
 *
 * @param {"api" | "ui" | "all"} target - Target log file(s) to truncate (`'api'`, `'ui'`, or `'all'`).
 * @example
 * ```js
 * await LOGS_COMMANDS.clear({ _args: ["clear", "all"] });
 * ```
 */
function cmdLogsClear(target) {
  const targets =
    target === "all" ? ["api", "ui"] : [target];

  for (const svc of targets) {
    const logFile = LOG_FILES[svc];
    if (!logFile) {
      console.error(`error: unknown service "${svc}" — use api, ui, or all`);
      process.exit(1);
    }
    if (!fs.existsSync(logFile)) {
      console.log(`  ${svc.toUpperCase()} log does not exist — nothing to clear.`);
      continue;
    }
    fs.truncateSync(logFile, 0);
    console.log(`  Cleared ${svc.toUpperCase()} log: ${logFile}`);
  }
}

const LOGS_COMMANDS = {
  api: () => cmdLogs("api"),
  ui: () => cmdLogs("ui"),
  clear: (flags) => {
    const target = (flags && flags._args && flags._args[1]) || "";
    if (!target || !["api", "ui", "all"].includes(target)) {
      console.error(`error: specify a target — use: api, ui, or all`);
      process.exit(1);
    }
    cmdLogsClear(target);
    return Promise.resolve();
  },
};

module.exports = { LOGS_COMMANDS };
