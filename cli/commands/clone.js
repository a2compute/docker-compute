/**
 * Clone command.
 * Commits an existing container to a Docker image snapshot and launches a new container from it.
 */

const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printError } = require("../lib/display");
const { chalk, withSpinner, printKeyValue } = require("../lib/ui");

/**
 * Clones an existing container into a new container via `POST /api/container/clone`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--source`/`-s`, `--name`/`-n`, optional `--port`/`-P`, optional `--type`/`-t`).
 * @returns {Promise<void>} Resolves once the cloned container summary has been printed.
 * @example
 * ```js
 * await cmdClone({ source: "base-pc", name: "cloned-pc", type: "desktop" });
 * ```
 */
async function cmdClone(flags) {
  const source = getFlag(flags, "source", "s");
  const name = getFlag(flags, "name", "n");
  const port = getFlag(flags, "port", "P");
  const type = getFlag(flags, "type", "t");

  if (!source) printError("--source (source container name) is required");
  if (!name) printError("--name (new container name) is required");

  const body = { source, name };
  if (port) body.port = parseInt(port, 10);
  if (type) body.modelType = type;

  const data = await withSpinner(
    `Cloning "${source}" → "${name}"...`,
    () => apiCall("POST", "/api/container/clone", body),
  );
  if (!data.success) printError(data.error || "Clone failed");

  const c = data.data || {};
  printKeyValue(
    [
      ["Name", chalk.bold.white(c.name || name)],
      ["Port", chalk.cyan(c.port ?? "-")],
      ["Password", c.password || "-"],
      ["ID", chalk.dim(c.containerId || "-")],
    ],
    `Cloned "${source}"`,
  );
}

module.exports = { cmdClone };
