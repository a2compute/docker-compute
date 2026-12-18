/**
 * Workspace commands: workspace-create, workspace-list, workspace-delete.
 * Each exported function maps 1:1 to a vncAPI workspace endpoint.
 */

const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printTable, printError, printResult } = require("../lib/display");
const { withSpinner } = require("../lib/ui");

/**
 * Creates a new workspace via `POST /api/workspaces` and prints its ID and name.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the created workspace table has been printed.
 * @example
 * ```js
 * await cmdWorkspaceCreate({ name: "research-lab" });
 * ```
 */
async function cmdWorkspaceCreate(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");
  const data = await withSpinner(`Creating workspace "${name}"...`, () =>
    apiCall("POST", "/api/workspaces", { name }),
  );
  if (!data.success) printError(data.error || "Workspace create failed");
  const ws = data.workspace;
  printTable([{ id: ws.id, name: ws.name }], ["id", "name"]);
}

/**
 * Lists all workspaces with their container counts via `GET /api/workspaces`.
 *
 * @returns {Promise<void>} Resolves once the workspaces table has been printed.
 * @example
 * ```js
 * await cmdWorkspaceList();
 * ```
 */
async function cmdWorkspaceList() {
  const data = await withSpinner("Fetching workspaces...", () =>
    apiCall("GET", "/api/workspaces"),
  );
  if (!data.success) printError(data.error || "Workspace list failed");
  const rows = (data.workspaces || []).map((ws) => ({
    id: ws.id,
    name: ws.name,
    containers: ws.containerCount ?? "-",
  }));
  printTable(rows, ["id", "name", "containers"]);
}

/**
 * Deletes a workspace by its workspace ID via `DELETE /api/workspaces/:wid`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--wid`/`-w`).
 * @returns {Promise<void>} Resolves once the workspace has been deleted.
 * @example
 * ```js
 * await cmdWorkspaceDelete({ wid: "ws_12345" });
 * ```
 */
async function cmdWorkspaceDelete(flags) {
  const wid = getFlag(flags, "wid", "w");
  if (!wid) printError("--wid is required");
  const data = await withSpinner(`Deleting workspace "${wid}"...`, () =>
    apiCall("DELETE", `/api/workspaces/${wid}`),
  );
  if (!data.success) printError(data.error || "Workspace delete failed");
  printResult(data);
}

module.exports = { cmdWorkspaceCreate, cmdWorkspaceList, cmdWorkspaceDelete };
