/**
 * Activity history command.
 *
 * Usage:
 *   a2compute history --name <PC_NAME>
 *   a2compute history --name <PC_NAME> --tail 20
 *   a2compute history --name <PC_NAME> --head 10
 *   a2compute history --name <PC_NAME> --tail 10 --head 5
 *
 * --tail  (integer) — fetch the last N entries (newest → oldest, printed chronologically)
 * --head  (integer) — fetch the first N entries (oldest → newest)
 * Both omitted       — returns the last 20 entries
 * Both provided      — tail set + head set combined
 */

"use strict";

const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printTable, printError } = require("../lib/display");
const { chalk, withSpinner } = require("../lib/ui");

/**
 * Fetches and prints the activity history table for a container via `GET /api/container/:name/history`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, optional `--tail`/`-t`, optional `--head`/`-H`).
 * @returns {Promise<void>} Resolves once the history table or empty-state notice is printed.
 * @example
 * ```js
 * await cmdHistory({ name: "my-pc", tail: "20" });
 * ```
 */
async function cmdHistory(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");

  const tail = getFlag(flags, "tail", "t");
  const head = getFlag(flags, "head", "H");

  // Build query string
  const params = [];
  if (tail !== undefined) params.push(`tail=${encodeURIComponent(tail)}`);
  if (head !== undefined) params.push(`head=${encodeURIComponent(head)}`);
  const qs = params.length ? `?${params.join("&")}` : "";

  const data = await withSpinner(`Fetching activity history for "${name}"...`, () =>
    apiCall("GET", `/api/container/${name}/history${qs}`),
  );

  if (!data.success) printError(data.error || "History fetch failed");

  const records = data.history || [];

  if (records.length === 0) {
    console.log(chalk.dim("\n  No history recorded yet.\n"));
    return;
  }

  const rows = records.map((r) => ({
    id: r.id,
    timestamp: r.timestamp ? r.timestamp.replace("T", " ").slice(0, 19) : "-",
    type: r.activity_type || "-",
    agent: (r.agent || "-").slice(0, 30),
    command: (r.command || "-").slice(0, 60),
    output: (r.output || "").slice(0, 80),
    exit: r.exit_code ?? "-",
  }));

  printTable(rows, ["id", "timestamp", "type", "agent", "command", "output", "exit"]);
}

module.exports = { cmdHistory };
