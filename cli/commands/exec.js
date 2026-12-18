/**
 * Command execution commands: bash and exec.
 * Both run code inside a container via docker exec through the vncAPI.
 */

const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printError } = require("../lib/display");
const { withSpinner } = require("../lib/ui");

/**
 * Executes a shell command inside a container via `POST /api/container/:name/bash` and writes stdout/stderr.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--cmd`/`-C`).
 * @returns {Promise<void>} Resolves once the command completes with a zero exit status.
 * @example
 * ```js
 * await cmdBash({ name: "my-pc", cmd: "ls -la /root" });
 * ```
 */
async function cmdBash(flags) {
  const name = getFlag(flags, "name", "n");
  const cmd = getFlag(flags, "cmd", "C");
  if (!name) printError("--name is required");
  if (!cmd) printError("--cmd is required");

  const data = await withSpinner(`Running command on "${name}"...`, () =>
    apiCall("POST", `/api/container/${name}/bash`, {
      command: String(cmd),
    }),
  );

  if (data.stdout) process.stdout.write(data.stdout);
  if (data.stderr) process.stderr.write(data.stderr);
  if (!data.success) process.exit(data.exitCode || 1);
}

/**
 * Executes a Node.js code snippet inside a container via `POST /api/container/:name/exec` and writes stdout/stderr.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--code`).
 * @returns {Promise<void>} Resolves once the snippet finishes with a zero exit status.
 * @example
 * ```js
 * await cmdExec({ name: "my-pc", code: "console.log(process.version)" });
 * ```
 */
async function cmdExec(flags) {
  const name = getFlag(flags, "name", "n");
  const code = getFlag(flags, "code");
  if (!name) printError("--name is required");
  if (!code) printError("--code is required");

  const data = await withSpinner(`Executing code on "${name}"...`, () =>
    apiCall("POST", `/api/container/${name}/exec`, {
      code: String(code),
    }),
  );

  if (data.stdout) process.stdout.write(data.stdout);
  if (data.stderr) process.stderr.write(data.stderr);
  if (!data.success) process.exit(data.exitCode || 1);
}

module.exports = { cmdBash, cmdExec };
