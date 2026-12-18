/**
 * Network and status commands: health, port-ready, ready.
 * Used to check whether the vncAPI server and individual containers are reachable.
 */

const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printError } = require("../lib/display");
const { chalk, withSpinner, printSuccess, printWarn } = require("../lib/ui");

/**
 * Queries `GET /health` and prints the vncAPI server status and uptime.
 *
 * @returns {Promise<void>} Resolves once server health output has been printed.
 * @example
 * ```js
 * await cmdHealth();
 * ```
 */
async function cmdHealth() {
  const data = await withSpinner("Checking API server health...", () =>
    apiCall("GET", "/health"),
  );
  const statusStr =
    data.status === "ok"
      ? chalk.green(`● ${data.status}`)
      : chalk.yellow(String(data.status || "unknown"));
  console.log(
    `  ${chalk.dim("status:")} ${statusStr}  ${chalk.dim("uptime:")} ${chalk.cyan(`${Math.round(data.uptime)}s`)}`,
  );
}

/**
 * Checks whether a given host port is accepting HTTP connections via `GET /api/port-ready`.
 * Exits with code 0 if ready, or code 1 if not ready.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--port`/`-P`).
 * @returns {Promise<void>} Resolves after reporting readiness and exiting.
 * @example
 * ```js
 * await cmdPortReady({ port: "6080" });
 * ```
 */
async function cmdPortReady(flags) {
  const port = getFlag(flags, "port", "P");
  if (!port) printError("--port is required");

  const data = await withSpinner(`Checking port ${port}...`, () =>
    apiCall("GET", `/api/port-ready?port=${encodeURIComponent(port)}`),
  );
  if (data.ready) {
    printSuccess(`Port ${chalk.cyan(port)}: ${chalk.green("ready")}`);
    process.exit(0);
  } else {
    printWarn(`Port ${port}: not ready`);
    process.exit(1);
  }
}

/**
 * Checks whether a container's VNC or terminal port is accepting connections via `GET /api/container/:name/ready`.
 * Exits with code 0 if ready, or code 1 if not ready.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, optional `--port`/`-P`, optional `--type`/`-t`).
 * @returns {Promise<void>} Resolves after reporting container readiness and exiting.
 * @example
 * ```js
 * await cmdReady({ name: "my-pc", type: "desktop" });
 * ```
 */
async function cmdReady(flags) {
  const name = getFlag(flags, "name", "n");
  const port = getFlag(flags, "port", "P");
  const type = getFlag(flags, "type", "t");
  if (!name) printError("--name is required");

  const params = new URLSearchParams();
  if (port) params.set("port", port);
  if (type) params.set("type", type);

  const query = params.toString() ? `?${params.toString()}` : "";
  const data = await withSpinner(`Checking readiness of "${name}"...`, () =>
    apiCall("GET", `/api/container/${name}/ready${query}`),
  );

  if (data.ready) {
    printSuccess(`${chalk.bold.white(name)}: ${chalk.green("ready")}`);
    process.exit(0);
  } else {
    printWarn(`${name}: not ready`);
    process.exit(1);
  }
}

module.exports = { cmdHealth, cmdPortReady, cmdReady };
