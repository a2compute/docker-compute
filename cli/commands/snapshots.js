/**
 * Snapshot commands: snapshot-create, snapshot-list, snapshot-restore.
 * Manages full-state PC snapshots stored in persistent per-PC volumes.
 */

"use strict";

const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printTable, printError, printResult } = require("../lib/display");
const { chalk, withSpinner } = require("../lib/ui");

/**
 * Creates a snapshot of a container via `POST /api/container/:name/snapshots`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, optional `--title`/`-t`, optional `--full-system`/`-F`).
 * @returns {Promise<void>} Resolves once the snapshot has been created.
 * @example
 * ```js
 * await cmdSnapshotCreate({ name: "my-pc", title: "Before upgrade" });
 * ```
 */
async function cmdSnapshotCreate(flags) {
  const name = getFlag(flags, "name", "n");
  const title = getFlag(flags, "title", "t");
  const fullSystem = Boolean(getFlag(flags, "full-system", "F"));
  if (!name) printError("--name is required");

  const body = {};
  if (typeof title === "string" && title.trim()) {
    body.title = title.trim();
  }
  if (fullSystem) {
    body.fullSystem = true;
  }

  const label = fullSystem
    ? `Creating full-system snapshot for "${name}"...`
    : `Creating snapshot for "${name}"...`;
  const data = await withSpinner(label, () =>
    apiCall(
      "POST",
      `/api/container/${encodeURIComponent(name)}/snapshots`,
      body,
    ),
  );
  if (!data.success) printError(data.error || "Snapshot creation failed");
  printResult(data);
}

/**
 * Lists all saved snapshots for a container via `GET /api/container/:name/snapshots`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the snapshots table has been printed.
 * @example
 * ```js
 * await cmdSnapshotList({ name: "my-pc" });
 * ```
 */
async function cmdSnapshotList(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");

  const data = await withSpinner(`Fetching snapshots for "${name}"...`, () =>
    apiCall("GET", `/api/container/${encodeURIComponent(name)}/snapshots`),
  );
  if (!data.success) printError(data.error || "Snapshot list failed");

  const snapshots = data.snapshots || [];
  if (snapshots.length === 0) {
    console.log(chalk.dim(`\n  No snapshots found for "${name}".\n`));
    return;
  }

  const rows = snapshots.map((s) => ({
    id: s.id,
    title: s.title || "-",
    changes: s.changes !== null && s.changes !== undefined ? s.changes : "-",
    created: s.createdAt
      ? s.createdAt.replace("T", " ").slice(0, 19)
      : "-",
  }));

  printTable(rows, ["id", "title", "changes", "created"]);
}

/**
 * Restores a container to a previous snapshot via `POST /api/container/:name/snapshots/:id/restore`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--id`/`-i`).
 * @returns {Promise<void>} Resolves once the snapshot restore completes.
 * @example
 * ```js
 * await cmdSnapshotRestore({ name: "my-pc", id: "snap_001" });
 * ```
 */
async function cmdSnapshotRestore(flags) {
  const name = getFlag(flags, "name", "n");
  const id = getFlag(flags, "id", "i");
  if (!name) printError("--name is required");
  if (!id || id === true) printError("--id is required");

  const data = await withSpinner(
    `Restoring "${name}" to snapshot ${id}...`,
    () =>
      apiCall(
        "POST",
        `/api/container/${encodeURIComponent(name)}/snapshots/${encodeURIComponent(String(id))}/restore`,
      ),
  );
  if (!data.success) printError(data.error || "Snapshot restore failed");
  printResult(data);
}

module.exports = {
  cmdSnapshotCreate,
  cmdSnapshotList,
  cmdSnapshotRestore,
};
