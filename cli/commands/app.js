/**
 * App lifecycle commands: start, stop, restart, status.
 * Delegates to core/process-manager.js for cross-platform service control.
 *
 * Usage:
 *   a2compute app start    — start the API and UI dashboard in the background
 *   a2compute app stop     — stop them
 *   a2compute app restart  — stop then start
 *   a2compute app status   — show whether each service is running
 */

"use strict";

const { processManager } = require("a2compute-core");
const { chalk, withSpinner, printInfo } = require("../lib/ui");

/**
 * Starts the API and UI dashboard as background processes that survive terminal close.
 *
 * @returns {Promise<void>} Resolves once both services are started or confirmed already running.
 * @example
 * ```js
 * await APP_COMMANDS.start();
 * ```
 */
async function cmdAppStart() {
  const existing = await withSpinner("Checking service status...", () =>
    processManager.getStatus(),
  );
  if (existing.api.running && existing.ui.running) {
    console.log("");
    printInfo("Services are already running.\n");
    _printStatus(existing);
    console.log("");
    return;
  }

  const result = await withSpinner(
    "Starting A2Compute API and dashboard...",
    () => processManager.startServices(),
    { successText: "A2Compute services started" },
  );
  console.log("");
  _printStatus(result);
  console.log(
    `\n  ${chalk.dim("Logs:")}\n    ${chalk.dim("API")}  ${result.api.logFile}\n    ${chalk.dim("UI ")}  ${result.ui.logFile}\n`,
  );
  console.log(`  ${chalk.dim("To stop:")}   ${chalk.cyan("a2compute app stop")}\n`);
}

/**
 * Terminates both API and UI services and removes their PID files.
 *
 * @returns {Promise<void>} Resolves once both services have been stopped.
 * @example
 * ```js
 * await APP_COMMANDS.stop();
 * ```
 */
async function cmdAppStop() {
  await withSpinner(
    "Stopping A2Compute services...",
    () => processManager.stopServices(),
    { successText: "A2Compute services stopped" },
  );
}

/**
 * Stops and then starts both the API and UI services.
 *
 * @returns {Promise<void>} Resolves once the restart sequence completes.
 * @example
 * ```js
 * await APP_COMMANDS.restart();
 * ```
 */
async function cmdAppRestart() {
  await cmdAppStop();
  await cmdAppStart();
}

/**
 * Prints the current running state, URLs, and PIDs of the API and UI services.
 *
 * @returns {Promise<void>} Resolves after status has been displayed.
 * @example
 * ```js
 * await APP_COMMANDS.status();
 * ```
 */
async function cmdAppStatus() {
  const status = await withSpinner("Checking service status...", () =>
    processManager.getStatus(),
  );
  console.log("");
  _printStatus(status);
  console.log("");
}

/**
 * Pretty-prints formatted status lines for both the API and UI services.
 *
 * @param {{ api: { running: boolean, pid: number | null, url: string, urlSource?: string }, ui: { running: boolean, pid: number | null, url: string, urlSource?: string } }} status - Service status object returned by `processManager`.
 */
function _printStatus(status) {
  const apiTag = status.api.running
    ? chalk.green("● running")
    : chalk.gray("○ stopped");
  const uiTag = status.ui.running
    ? chalk.green("● running")
    : chalk.gray("○ stopped");
  const apiEnvTag =
    status.api.urlSource === "env"
      ? chalk.yellow(" (from env A2COMPUTE_API_URL)")
      : "";
  const uiEnvTag =
    status.ui.urlSource === "env"
      ? chalk.yellow(" (from env A2COMPUTE_UI_URL)")
      : "";
  const apiPid = status.api.pid ? chalk.dim(`  (PID ${status.api.pid})`) : "";
  const uiPid = status.ui.pid ? chalk.dim(`  (PID ${status.ui.pid})`) : "";

  console.log(
    `  ${chalk.bold("API")}  ${apiTag}  ${chalk.cyan(status.api.url)}${apiEnvTag}${apiPid}`,
  );
  console.log(
    `  ${chalk.bold("UI ")}  ${uiTag}  ${chalk.cyan(status.ui.url)}${uiEnvTag}${uiPid}`,
  );
}

/** Dispatch map for subcommands. */
const APP_COMMANDS = {
  start: cmdAppStart,
  stop: cmdAppStop,
  restart: cmdAppRestart,
  status: cmdAppStatus,
};

module.exports = { APP_COMMANDS };
