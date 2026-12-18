/**
 * Activity logging helpers — host-side SQLite, one database file per container.
 *
 * Each container gets its own database at api/data/history/<name>.db.
 * The file is created automatically on first write and deleted when the
 * container is removed. No Docker images need to be rebuilt.
 *
 * Design decisions:
 * - `logActivity` is fire-and-forget: it never throws and never blocks,
 *   so a failed write cannot crash or slow down an API response.
 * - `sqlite3` is already a production dependency — no new packages needed.
 * - The DB file is opened, written, and closed per-operation (no persistent
 *   connection pool needed; activity writes are infrequent).
 */

import sqlite3 from "sqlite3";
import fs from "fs";
import path from "path";
import { HISTORY_DIR } from "../paths";

/** Supported activity types stored in the history database. */
export type ActivityType =
  | "bash"
  | "python"
  | "exec"
  | "screenshot"
  | "click"
  | "type"
  | "key"
  | "scroll"
  | "drag"
  | "mousedown"
  | "mouseup"
  | "schedule_start"
  | "schedule_shutdown";

/** Payload written to the history database for a single operation. */
export interface ActivityEntry {
  activityType: ActivityType;
  /** Caller identity: X-Agent-Name header → X-Forwarded-For → req.ip */
  agent: string;
  /** The command, code, or action description */
  command: string;
  /** Combined stdout + stderr */
  output?: string;
  /** Process exit code; 0 = success */
  exitCode?: number;
}

/** A single row returned from the history database. */
export interface HistoryRecord {
  id: number;
  timestamp: string;
  activity_type: string;
  agent: string | null;
  command: string | null;
  output: string | null;
  exit_code: number | null;
}

/** Options for querying the history database. */
export interface HistoryQueryOptions {
  /** Return the last N activities (chronological order). */
  tail?: number;
  /** Return the first N activities (chronological order). */
  head?: number;
}

// --- Internal helpers ---

/**
 * Resolves the absolute SQLite history database path for a given container name.
 *
 * @param containerName - Canonical container name used as the `.db` filename stem.
 * @returns Absolute path to `api/data/history/<containerName>.db`.
 */
function dbPath(containerName: string): string {
  return path.join(HISTORY_DIR, `${containerName}.db`);
}

/** CREATE TABLE IF NOT EXISTS DDL shared by log and query. */
const CREATE_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS activities (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp     TEXT    NOT NULL,
    activity_type TEXT    NOT NULL,
    agent         TEXT,
    command       TEXT,
    output        TEXT,
    exit_code     INTEGER
  )
`;

/**
 * Opens a `sqlite3.Database` at `filePath`, executes `fn`, and closes the handle before settling.
 *
 * @param filePath - Absolute path to the SQLite database file to open or create.
 * @param fn - Async callback that runs queries against the open database connection.
 * @returns A promise resolving to the return value of `fn` after the database handle closes.
 */
function withDb<T>(
  filePath: string,
  fn: (db: sqlite3.Database) => Promise<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const db = new sqlite3.Database(filePath, (err) => {
      if (err) { reject(err); return; }

      fn(db)
        .then((result) => {
          db.close((closeErr) => {
            if (closeErr) reject(closeErr);
            else resolve(result);
          });
        })
        .catch((fnErr) => {
          db.close(() => reject(fnErr));
        });
    });
  });
}

/**
 * Executes a parameterized SQL statement (`INSERT`, `CREATE TABLE`, etc.) against a sqlite3 database.
 *
 * @param db - Open `sqlite3.Database` connection.
 * @param sql - SQL statement string with optional `?` placeholders.
 * @param params - Positional bind parameter values. Defaults to `[]`.
 * @returns A promise that resolves when the SQL statement finishes executing.
 */
function dbRun(db: sqlite3.Database, sql: string, params: unknown[] = []): Promise<void> {
  return new Promise((resolve, reject) => {
    db.run(sql, params, (err) => (err ? reject(err) : resolve()));
  });
}

/**
 * Executes a parameterized `SELECT` query and returns all matching activity history rows.
 *
 * @param db - Open `sqlite3.Database` connection.
 * @param sql - SQL `SELECT` query string with optional `?` placeholders.
 * @param params - Positional bind parameter values. Defaults to `[]`.
 * @returns A promise resolving to an array of {@link HistoryRecord} rows.
 */
function dbAll(db: sqlite3.Database, sql: string, params: unknown[] = []): Promise<HistoryRecord[]> {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) =>
      err ? reject(err) : resolve(rows as HistoryRecord[]),
    );
  });
}

// --- Exported API ---

/**
 * Records a single activity entry in the container's per-PC SQLite history database.
 * Runs fire-and-forget without blocking or throwing, creating the database file on first write.
 *
 * @param containerName - Canonical container name used to locate its history database.
 * @param entry - Activity payload containing type, actor, command, optional output, and exit code.
 * @returns Nothing.
 *
 * @example
 * ```ts
 * logActivity("dev-pc", {
 *   activityType: "bash",
 *   agent: "alice",
 *   command: "ls -la",
 *   output: "total 12",
 *   exitCode: 0,
 * });
 * ```
 */
export function logActivity(
  containerName: string,
  entry: ActivityEntry,
): void {
  fs.mkdirSync(HISTORY_DIR, { recursive: true });

  withDb(dbPath(containerName), async (db) => {
    await dbRun(db, CREATE_TABLE_SQL);
    await dbRun(
      db,
      `INSERT INTO activities (timestamp, activity_type, agent, command, output, exit_code)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        new Date().toISOString(),
        entry.activityType,
        entry.agent ?? "",
        entry.command ?? "",
        (entry.output ?? "").slice(0, 4096),
        entry.exitCode ?? 0,
      ],
    );
  }).catch(() => {
    // Silently discard errors — a failed history write must never surface
  });
}

/**
 * Queries a container's activity history database for the earliest (`head`) and/or most recent (`tail`) rows.
 * Defaults to the last 20 chronological entries when neither `tail` nor `head` is provided.
 *
 * @param containerName - Canonical container name whose history database should be queried.
 * @param options - Optional `tail` and `head` row count limits.
 * @returns A promise resolving to matching {@link HistoryRecord} entries (or `[]` if no history file exists).
 *
 * @example
 * ```ts
 * const recent = await queryHistory("dev-pc", { tail: 50 });
 * ```
 */
export async function queryHistory(
  containerName: string,
  options: HistoryQueryOptions = {},
): Promise<HistoryRecord[]> {
  const file = dbPath(containerName);
  if (!fs.existsSync(file)) return [];

  const { head } = options;
  let { tail } = options;
  if (tail === undefined && head === undefined) tail = 20;

  return withDb(file, async (db) => {
    await dbRun(db, CREATE_TABLE_SQL); // ensure table exists even on a brand-new file
    const rows: HistoryRecord[] = [];

    if (tail !== undefined) {
      const tailRows = await dbAll(
        db,
        "SELECT * FROM activities ORDER BY id DESC LIMIT ?",
        [tail],
      );
      rows.push(...tailRows.reverse()); // return in chronological order
    }

    if (head !== undefined) {
      const headRows = await dbAll(
        db,
        "SELECT * FROM activities ORDER BY id ASC LIMIT ?",
        [head],
      );
      rows.push(...headRows);
    }

    return rows;
  });
}

/**
 * Permanently deletes the SQLite activity history database file for a removed container.
 * Silently no-ops if the file does not exist.
 *
 * @param containerName - Canonical container name whose history `.db` file should be unlinked.
 * @returns Nothing.
 *
 * @example
 * ```ts
 * deleteHistory("dev-pc");
 * ```
 */
export function deleteHistory(containerName: string): void {
  const file = dbPath(containerName);
  fs.unlink(file, () => {}); // ignore errors (file may not exist)
}
