/**
 * Stable path constants for the API server.
 *
 * Problem: TypeScript compiles source files from api/ into api/dist/, so
 * __dirname inside a compiled file points to api/dist/... rather than api/...
 * Any path built with __dirname that worked at dev-time (ts-node) silently
 * resolves to the wrong directory at runtime (compiled dist/).
 *
 * Solution: walk up from __dirname until we find the directory that contains
 * package.json — that is always api/ regardless of whether we are running
 * from source or compiled output.
 */

import path from "path";
import fs from "fs";

/**
 * Walks up the directory tree from `dir` until the `api/` root directory containing `package.json` is located.
 *
 * @param dir - Starting directory path (typically `__dirname`).
 * @returns Absolute path to the nearest ancestor directory containing `package.json`.
 */
function findApiRoot(dir: string): string {
  if (fs.existsSync(path.join(dir, "package.json"))) return dir;
  const parent = path.dirname(dir);
  if (parent === dir) throw new Error("[paths] Could not locate api/package.json");
  return findApiRoot(parent);
}

/** Absolute path to the api/ root (e.g. /home/user/project/api). */
export const API_ROOT = findApiRoot(__dirname);

/** Absolute path to api/data/ (or override via A2COMPUTE_DATA_DIR) — where vncapi.sqlite lives. */
export const DATA_DIR = process.env.A2COMPUTE_DATA_DIR
  ? path.resolve(process.env.A2COMPUTE_DATA_DIR)
  : path.join(API_ROOT, "data");

/** Absolute path to api/data/history/ — one .db file per container, keyed by name. */
export const HISTORY_DIR = path.join(DATA_DIR, "history");

/** Absolute path to api/uploads/ — static files served over HTTP. */
export const UPLOADS_DIR = path.join(API_ROOT, "uploads");
