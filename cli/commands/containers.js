/**
 * Container lifecycle commands: create, list, start, stop, pause, unpause, restart, delete.
 * Each exported function maps 1:1 to a vncAPI endpoint.
 */

const { apiCall, apiStream } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printTable, printError, printResult } = require("../lib/display");
const { chalk, startSpinner, withSpinner } = require("../lib/ui");
const { DEFAULTS } = require("../config");

/**
 * Creates one or more desktop/terminal containers via `POST /api/start-containers-batch` (SSE stream) and displays a summary table.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--type`/`-t`, `--password`/`-p`, `--port`/`-P`, `--count`/`-c`, `--width`/`-W`, `--height`/`-H`, `--wid`/`-w`).
 * @returns {Promise<void>} Resolves once all containers are created and printed.
 * @example
 * ```js
 * await cmdCreate({ name: "my-pc", type: "desktop", width: "1280", height: "720" });
 * ```
 */
async function cmdCreate(flags) {
  const name = getFlag(flags, "name", "n") || "";
  const type = getFlag(flags, "type", "t") || DEFAULTS.containerType;
  const password = getFlag(flags, "password", "p") || DEFAULTS.password;
  const port = getFlag(flags, "port", "P");
  const count = parseInt(getFlag(flags, "count", "c") || "1", 10);
  const width = parseInt(getFlag(flags, "width", "W") || "1024", 10);
  const height = parseInt(getFlag(flags, "height", "H") || "768", 10);
  const wid = getFlag(flags, "wid", "w");

  if (!["desktop", "terminal"].includes(type)) {
    printError('--type must be "desktop" or "terminal"');
  }

  const body = { name, type, password, count, width, height };
  if (port) body.port = parseInt(port, 10);
  if (wid) body.workspaceId = wid;

  const label = name ? `"${name}"` : `${count} ${type}`;
  const spinner = startSpinner(
    count > 1
      ? `Creating ${count} ${type} PCs (${label})...`
      : `Creating ${type} PC ${label}...`,
  );

  const rows = [];
  try {
    await apiStream("POST", "/api/start-containers-batch", body, (msg) => {
      if (msg.type === "container") {
        const c = msg.data;
        rows.push({
          name: c.name,
          type: c.type,
          port: c.port,
          password: c.password,
          geometry: c.width && c.height ? `${c.width}x${c.height}` : "-",
          id: c.uuid || c.dockerId,
        });
        spinner.text = chalk.cyan(
          `Creating PCs (${rows.length}/${count} ready: ${c.name})...`,
        );
      }
      if (msg.type === "status" && msg.message) {
        spinner.text = chalk.cyan(msg.message);
      }
      if (msg.type === "error") {
        spinner.fail(chalk.red(msg.error || "Create failed"));
        process.exit(1);
      }
    });
    spinner.succeed(
      chalk.green(
        rows.length === 1
          ? `Created PC "${rows[0].name}"`
          : `Created ${rows.length} PC(s)`,
      ),
    );
  } catch (err) {
    spinner.fail(chalk.red(err.message || "Create failed"));
    process.exit(1);
  }
  printTable(rows, ["name", "type", "port", "password", "geometry", "id"]);
}

/**
 * Fetches and prints a formatted table of all accessible containers via `GET /api/containers`.
 *
 * @returns {Promise<void>} Resolves once the container table has been printed.
 * @example
 * ```js
 * await cmdList();
 * ```
 */
async function cmdList() {
  const data = await withSpinner("Fetching PCs...", () =>
    apiCall("GET", "/api/containers"),
  );
  if (!data.success) printError(data.error || "List failed");

  const rows = (data.containers || []).map((c) => ({
    "#": c.numericId || "-",
    name: c.name,
    status: c.status,
    type: c.type || "-",
    isOwner: c.isOwner ? "owner" : "collab (invited)",
    "vnc port": c.port || "-",
    "term port": c.termPort || "-",
    geometry:
      c.geometry || (c.width && c.height ? `${c.width}x${c.height}` : "-"),
    uuid: c.id,
    image: c.image,
  }));
  printTable(rows, [
    "#",
    "name",
    "status",
    "type",
    "isOwner",
    "vnc port",
    "term port",
    "geometry",
    "uuid",
    "image",
  ]);
}

/**
 * Starts a stopped container via `POST /api/container/:name/start`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the container has started.
 * @example
 * ```js
 * await cmdStart({ name: "my-pc" });
 * ```
 */
async function cmdStart(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");
  const data = await withSpinner(`Starting "${name}"...`, () =>
    apiCall("POST", `/api/container/${name}/start`),
  );
  if (!data.success) printError(data.error || "Start failed");
  printResult(data);
}

/**
 * Stops a running container via `POST /api/container/:name/stop`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the container has stopped.
 * @example
 * ```js
 * await cmdStop({ name: "my-pc" });
 * ```
 */
async function cmdStop(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");
  const data = await withSpinner(`Stopping "${name}"...`, () =>
    apiCall("POST", `/api/container/${name}/stop`),
  );
  if (!data.success) printError(data.error || "Stop failed");
  printResult(data);
}

/**
 * Pauses a running container via `POST /api/container/:name/pause`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the container is paused.
 * @example
 * ```js
 * await cmdPause({ name: "my-pc" });
 * ```
 */
async function cmdPause(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");
  const data = await withSpinner(`Pausing "${name}"...`, () =>
    apiCall("POST", `/api/container/${name}/pause`),
  );
  if (!data.success) printError(data.error || "Pause failed");
  printResult(data);
}

/**
 * Unpauses a paused container via `POST /api/container/:name/unpause`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the container is resumed.
 * @example
 * ```js
 * await cmdUnpause({ name: "my-pc" });
 * ```
 */
async function cmdUnpause(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");
  const data = await withSpinner(`Unpausing "${name}"...`, () =>
    apiCall("POST", `/api/container/${name}/unpause`),
  );
  if (!data.success) printError(data.error || "Unpause failed");
  printResult(data);
}

/**
 * Restarts a container via `POST /api/container/:name/restart`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the container has restarted.
 * @example
 * ```js
 * await cmdRestart({ name: "my-pc" });
 * ```
 */
async function cmdRestart(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");
  const data = await withSpinner(`Restarting "${name}"...`, () =>
    apiCall("POST", `/api/container/${name}/restart`),
  );
  if (!data.success) printError(data.error || "Restart failed");
  printResult(data);
}

/**
 * Deletes a container (and optionally its attached volumes when `--all`/`-a` is set) via `DELETE /api/container/:name`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, optional `--all`/`-a`).
 * @returns {Promise<void>} Resolves once the container has been deleted.
 * @example
 * ```js
 * await cmdDelete({ name: "my-pc", all: true });
 * ```
 */
async function cmdDelete(flags) {
  const name = getFlag(flags, "name", "n");
  const deleteAll = Boolean(getFlag(flags, "all", "a"));
  if (!name) printError("--name is required");
  const qs = deleteAll ? "?all=true" : "";
  const msg = deleteAll
    ? `Deleting "${name}" and attached volumes...`
    : `Deleting "${name}"...`;
  const data = await withSpinner(msg, () =>
    apiCall("DELETE", `/api/container/${encodeURIComponent(name)}${qs}`),
  );
  if (!data.success) printError(data.error || "Delete failed");
  printResult(data);
}

/**
 * Runs a shell command inside a container and streams stdout/stderr live via `POST /api/container/:name/streambash` (SSE).
 * Exits with the remote command's exit code if non-zero.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--cmd`/`-C`).
 * @returns {Promise<void>} Resolves when the streamed command finishes with exit code 0.
 * @example
 * ```js
 * await cmdStreamBash({ name: "my-pc", cmd: "apt-get update" });
 * ```
 */
async function cmdStreamBash(flags) {
  const name = getFlag(flags, "name", "n");
  const cmd = getFlag(flags, "cmd", "C");
  if (!name) printError("--name is required");
  if (!cmd) printError("--cmd is required");

  let exitCode = 0;
  await apiStream(
    "POST",
    `/api/container/${name}/streambash`,
    { command: cmd },
    (msg) => {
      if (msg.type === "stdout") process.stdout.write(msg.chunk);
      if (msg.type === "stderr") process.stderr.write(msg.chunk);
      if (msg.type === "exit") exitCode = msg.code;
      if (msg.type === "error") {
        process.stderr.write(`Error: ${msg.message}\n`);
        exitCode = 1;
      }
    },
  );
  if (exitCode !== 0) process.exit(exitCode);
}

module.exports = {
  cmdCreate,
  cmdList,
  cmdStart,
  cmdStop,
  cmdPause,
  cmdUnpause,
  cmdRestart,
  cmdDelete,
  cmdStreamBash,
};
