/**
 * UI lifecycle commands: start, stop, status.
 * Delegates to core/process-manager.js for cross-platform service control.
 *
 * Usage:
 *   a2compute ui start   — start the API and UI dashboard in the background
 *   a2compute ui stop    — stop them
 *   a2compute ui status  — show whether each service is running
 */

"use strict";

const { processManager } = require("a2compute-core");

/**
 * Starts the API and UI dashboard as background processes that survive terminal close (`a2compute ui start`).
 *
 * @returns {Promise<void>} Resolves once both services are running and status has been printed.
 * @example
 * ```js
 * await UI_COMMANDS.start();
 * ```
 */
async function cmdUiStart() {
  const existing = await processManager.getStatus();
  if (existing.api.running && existing.ui.running) {
    console.log("\n  Services are already running.\n");
    _printStatus(existing);
    return;
  }

  console.log("\n  Starting A2Compute services...\n");
  const result = await processManager.startServices();
  console.log("  Done.\n");
  _printStatus(result);
  console.log(
    `\n  Logs:\n    API  ${result.api.logFile}\n    UI   ${result.ui.logFile}\n`,
  );
  console.log("  To stop:   a2compute ui stop\n");
}

/**
 * Terminates both API and UI services and removes their PID files (`a2compute ui stop`).
 *
 * @returns {Promise<void>} Resolves once both services have been stopped.
 * @example
 * ```js
 * await UI_COMMANDS.stop();
 * ```
 */
async function cmdUiStop() {
  console.log("\n  Stopping A2Compute services...\n");
  await processManager.stopServices();
  console.log("\n  Done.\n");
}

/**
 * Prints the current run state, URLs, and PIDs of the API and UI services (`a2compute ui status`).
 *
 * @returns {Promise<void>} Resolves once service status has been printed.
 * @example
 * ```js
 * await UI_COMMANDS.status();
 * ```
 */
async function cmdUiStatus() {
  const status = await processManager.getStatus();
  console.log("");
  _printStatus(status);
  console.log("");
}

/**
 * Pretty-prints plain-text status lines for both the API and UI services.
 *
 * @param {{ api: { running: boolean, pid: number | null, url: string }, ui: { running: boolean, pid: number | null, url: string } }} status - Service status object returned by `processManager`.
 */
function _printStatus(status) {
  const apiTag = status.api.running ? "running" : "stopped";
  const uiTag = status.ui.running ? "running" : "stopped";
  const apiPid = status.api.pid ? `  (PID ${status.api.pid})` : "";
  const uiPid = status.ui.pid ? `  (PID ${status.ui.pid})` : "";

  console.log(`  API  ${apiTag.padEnd(7)}  ${status.api.url}${apiPid}`);
  console.log(`  UI   ${uiTag.padEnd(7)}  ${status.ui.url}${uiPid}`);
}

/** Dispatch map for subcommands. */
const UI_COMMANDS = {
  start: cmdUiStart,
  stop: cmdUiStop,
  status: cmdUiStatus,
};

module.exports = { UI_COMMANDS };
