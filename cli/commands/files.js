/**
 * File operation commands: ls, rm, upload, download.
 * All operate on the container's filesystem via the vncAPI.
 */

const fs = require("fs");
const path = require("path");
const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printError } = require("../lib/display");
const { chalk, withSpinner, printSuccess } = require("../lib/ui");
const { DEFAULTS } = require("../config");

/**
 * Lists files in a container directory via `GET /api/container/:name/files/list`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, optional `--path`, defaults to `/root`).
 * @returns {Promise<void>} Resolves once the directory listing has been written to stdout.
 * @example
 * ```js
 * await cmdFilesLs({ name: "my-pc", path: "/root" });
 * ```
 */
async function cmdFilesLs(flags) {
  const name = getFlag(flags, "name", "n");
  const targetPath = getFlag(flags, "path") || DEFAULTS.filesPath;
  if (!name) printError("--name is required");

  const data = await apiCall(
    "GET",
    `/api/container/${name}/files/list?path=${encodeURIComponent(targetPath)}`,
  );
  if (!data.success) printError(data.error || "List files failed");
  process.stdout.write(data.files || "");
}

/**
 * Deletes a file or directory inside a container via `DELETE /api/container/:name/files`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--path`).
 * @returns {Promise<void>} Resolves once the target path has been removed.
 * @example
 * ```js
 * await cmdFilesRm({ name: "my-pc", path: "/root/temp.txt" });
 * ```
 */
async function cmdFilesRm(flags) {
  const name = getFlag(flags, "name", "n");
  const targetPath = getFlag(flags, "path");
  if (!name) printError("--name is required");
  if (!targetPath) printError("--path is required");

  const data = await withSpinner(`Deleting "${targetPath}" in "${name}"...`, () =>
    apiCall(
      "DELETE",
      `/api/container/${name}/files?path=${encodeURIComponent(targetPath)}`,
    ),
  );
  if (!data.success) printError(data.error || "Delete file failed");
  printSuccess(data.message || "Deleted.");
}

/**
 * Reads a host file, base64-encodes it, and uploads it into a container via `POST /api/container/:name/files/upload`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--from` host path, `--to` container path).
 * @returns {Promise<void>} Resolves once the file upload completes.
 * @example
 * ```js
 * await cmdFilesUpload({ name: "my-pc", from: "./app.py", to: "/root/app.py" });
 * ```
 */
async function cmdFilesUpload(flags) {
  const name = getFlag(flags, "name", "n");
  const hostPath = getFlag(flags, "from");
  const containerPath = getFlag(flags, "to");
  if (!name) printError("--name is required");
  if (!hostPath) printError("--from (host path) is required");
  if (!containerPath) printError("--to (container path) is required");

  let content;
  try {
    content = fs.readFileSync(hostPath);
  } catch (err) {
    printError(`Cannot read host file: ${err.message}`);
  }

  const data = await withSpinner(
    `Uploading ${path.basename(hostPath)} → ${name}:${containerPath}...`,
    () =>
      apiCall("POST", `/api/container/${name}/files/upload`, {
        path: containerPath,
        content: content.toString("base64"),
        encoding: "base64",
      }),
  );
  if (!data.success) printError(data.error || "Upload failed");
  printSuccess(data.message || `Uploaded to ${name}:${containerPath}`);
}

/**
 * Downloads a file from a container via `GET /api/container/:name/files/download` and writes it to the host filesystem.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--from` container path, `--to` host path).
 * @returns {Promise<void>} Resolves once the downloaded file is saved locally.
 * @example
 * ```js
 * await cmdFilesDownload({ name: "my-pc", from: "/root/out.log", to: "./out.log" });
 * ```
 */
async function cmdFilesDownload(flags) {
  const name = getFlag(flags, "name", "n");
  const containerPath = getFlag(flags, "from");
  const hostPath = getFlag(flags, "to");
  if (!name) printError("--name is required");
  if (!containerPath) printError("--from (container path) is required");
  if (!hostPath) printError("--to (host path) is required");

  const data = await withSpinner(
    `Downloading ${name}:${containerPath}...`,
    () =>
      apiCall(
        "GET",
        `/api/container/${name}/files/download?path=${encodeURIComponent(containerPath)}`,
      ),
  );
  if (!data.success) printError(data.error || "Download failed");

  const buf = Buffer.from(data.content, data.encoding || "base64");
  const outPath = path.resolve(hostPath);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buf);
  printSuccess(`Downloaded to ${chalk.cyan(outPath)} ${chalk.dim(`(${buf.length} bytes)`)}`);
}

module.exports = { cmdFilesLs, cmdFilesRm, cmdFilesUpload, cmdFilesDownload };
