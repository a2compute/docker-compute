/**
 * vncAPI — Entry point.
 * Sets up Express middleware, mounts route modules, attaches the WebSocket proxy,
 * and starts the HTTP server. The database connection is established before
 * the server begins listening so all routes have access to the DB on first request.
 */

// --- Synchronous, colored console override ---
// When stdout is redirected to a log file (not a TTY), Node.js buffers output.
// fs.writeSync bypasses that buffer so every console.log appears immediately.
import fs from "fs";

/**
 * Patches global `console` methods to write timestamped, ANSI-colored lines
 * synchronously via `fs.writeSync` so redirected non-TTY log files flush
 * immediately without Node.js stream buffering.
 *
 * @returns {void}
 */
(function patchConsole() {
  /**
   * Writes raw text to a file descriptor, ignoring write errors on closed streams.
   *
   * @param {number} fd - Target POSIX file descriptor (`1` for stdout, `2` for stderr).
   * @param {string} text - Formatted log line to write.
   * @returns {void}
   */
  const write = (fd: number, text: string): void => {
    try { fs.writeSync(fd, text); } catch { /* ignore write errors */ }
  };

  /**
   * Formats log arguments into a timestamped ANSI-colored line.
   *
   * @param {string} ansi - ANSI color escape sequence for the severity label.
   * @param {string} label - Fixed-width severity label (e.g. `"info "`, `"warn "`, `"error"`).
   * @param {unknown[]} args - Arbitrary values passed to the console method.
   * @returns {string} Formatted log line terminated with a newline.
   */
  const fmt = (ansi: string, label: string, args: unknown[]): string => {
    const t = new Date().toISOString().slice(11, 23); // HH:MM:SS.mmm
    const msg = args
      .map((a) => (typeof a === "string" ? a : JSON.stringify(a, null, 2)))
      .join(" ");
    return `\x1b[2m${t}\x1b[0m ${ansi}${label}\x1b[0m ${msg}\n`;
  };

  console.log   = (...a: unknown[]) => write(1, fmt("\x1b[36m", "info ", a)); // cyan
  console.info  = (...a: unknown[]) => write(1, fmt("\x1b[36m", "info ", a));
  console.warn  = (...a: unknown[]) => write(1, fmt("\x1b[33m", "warn ", a)); // yellow
  console.error = (...a: unknown[]) => write(2, fmt("\x1b[31m", "error", a)); // red
})();

// --- Windows subprocess visibility patch ---
// child_process.exec, execFile, spawn (and sync variants) open a visible CMD
// window for each Docker command on Windows unless windowsHide is set. Patch
// all of them once here, before any routes or helpers are loaded.
if (process.platform === "win32") {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cp = require("child_process") as typeof import("child_process");

  type AnyFn = (...args: unknown[]) => unknown;
  const _exec = cp.exec.bind(cp) as unknown as AnyFn;
  /**
   * Windows-patched `child_process.exec` wrapper that forces `windowsHide: true`.
   *
   * @param {string} command - Shell command string to execute.
   * @param {...unknown} rest - Optional options object and/or completion callback.
   * @returns {unknown} Underlying `ChildProcess` handle returned by `cp.exec`.
   */
  (cp as unknown as Record<string, unknown>).exec = function patchedExec(
    command: string,
    ...rest: unknown[]
  ) {
    if (typeof rest[0] === "function" || rest.length === 0) {
      return _exec(command, { windowsHide: true }, ...rest);
    }
    (rest[0] as Record<string, unknown>).windowsHide = true;
    return _exec(command, ...rest);
  };

  const _execFile = cp.execFile.bind(cp) as unknown as AnyFn;
  /**
   * Windows-patched `child_process.execFile` wrapper that injects `windowsHide: true`.
   *
   * @param {string} file - Executable path or command name.
   * @param {unknown} [args] - Argument list, options object, or completion callback.
   * @param {unknown} [options] - Execution options or callback when `args` is an array.
   * @param {unknown} [callback] - Completion callback when both `args` and `options` are provided.
   * @returns {unknown} Underlying `ChildProcess` handle returned by `cp.execFile`.
   */
  (cp as unknown as Record<string, unknown>).execFile = function patchedExecFile(
    file: string,
    args?: unknown,
    options?: unknown,
    callback?: unknown,
  ) {
    if (typeof args === "function" || args === undefined) {
      return _execFile(file, [], { windowsHide: true }, args);
    }
    if (Array.isArray(args)) {
      if (typeof options === "function" || options === undefined) {
        return _execFile(file, args, { windowsHide: true }, options);
      }
      return _execFile(
        file,
        args,
        { windowsHide: true, ...(options as Record<string, unknown>) },
        callback,
      );
    }
    // execFile(file, options, callback)
    return _execFile(
      file,
      { windowsHide: true, ...(args as Record<string, unknown>) },
      options,
    );
  };

  const _spawn = cp.spawn.bind(cp) as unknown as AnyFn;
  /**
   * Windows-patched `child_process.spawn` wrapper that injects `windowsHide: true`.
   *
   * @param {string} command - Executable name or path to spawn.
   * @param {unknown} args - Argument array or spawn options object.
   * @param {Record<string, unknown>} [options] - Spawn options when `args` is an array.
   * @returns {unknown} Underlying `ChildProcess` handle returned by `cp.spawn`.
   */
  (cp as unknown as Record<string, unknown>).spawn = function patchedSpawn(
    command: string,
    args: unknown,
    options?: Record<string, unknown>,
  ) {
    if (Array.isArray(args)) {
      return _spawn(command, args, { windowsHide: true, ...(options ?? {}) });
    }
    // spawn(cmd, options) — no args array
    return _spawn(command, { windowsHide: true, ...((args as object) ?? {}) });
  };

  const _execSync = cp.execSync.bind(cp) as unknown as AnyFn;
  /**
   * Windows-patched `child_process.execSync` wrapper that injects `windowsHide: true`.
   *
   * @param {string} command - Shell command string to execute synchronously.
   * @param {Record<string, unknown>} [options] - Synchronous execution options.
   * @returns {unknown} Command stdout as a `Buffer` or `string`.
   */
  (cp as unknown as Record<string, unknown>).execSync = function patchedExecSync(
    command: string,
    options?: Record<string, unknown>,
  ) {
    return _execSync(command, { windowsHide: true, ...(options ?? {}) });
  };

  const _execFileSync = cp.execFileSync.bind(cp) as unknown as AnyFn;
  /**
   * Windows-patched `child_process.execFileSync` wrapper that injects `windowsHide: true`.
   *
   * @param {string} file - Executable name or path.
   * @param {unknown} [args] - Argument array or options object.
   * @param {Record<string, unknown>} [options] - Synchronous execution options.
   * @returns {unknown} Command stdout as a `Buffer` or `string`.
   */
  (cp as unknown as Record<string, unknown>).execFileSync = function patchedExecFileSync(
    file: string,
    args?: unknown,
    options?: Record<string, unknown>,
  ) {
    if (Array.isArray(args)) {
      return _execFileSync(file, args, { windowsHide: true, ...(options ?? {}) });
    }
    return _execFileSync(file, { windowsHide: true, ...((args as object) ?? {}) });
  };

  const _spawnSync = cp.spawnSync.bind(cp) as unknown as AnyFn;
  /**
   * Windows-patched `child_process.spawnSync` wrapper that injects `windowsHide: true`.
   *
   * @param {string} command - Executable name or path to spawn synchronously.
   * @param {unknown} [args] - Argument array or options object.
   * @param {Record<string, unknown>} [options] - Synchronous spawn options.
   * @returns {unknown} Synchronous `SpawnSyncReturns` object.
   */
  (cp as unknown as Record<string, unknown>).spawnSync = function patchedSpawnSync(
    command: string,
    args?: unknown,
    options?: Record<string, unknown>,
  ) {
    if (Array.isArray(args)) {
      return _spawnSync(command, args, { windowsHide: true, ...(options ?? {}) });
    }
    return _spawnSync(command, { windowsHide: true, ...((args as object) ?? {}) });
  };
}

// --- Imports ---

import path from "path";
import express, { Request, Response, NextFunction } from "express";
import { UPLOADS_DIR } from "./paths";
import cors from "cors";
import http from "http";
import { WebSocketServer } from "ws";

import containersRouter from "./routes/containers";
import readinessRouter from "./routes/readiness";
import filesRouter from "./routes/files";
import computersRouter from "./routes/computers";
import workspacesRouter from "./routes/workspaces";
import statsRouter from "./routes/stats";
import networksRouter from "./routes/networks";
import historyRouter from "./routes/history";
import snapshotsRouter from "./routes/snapshots";
import authRouter from "./routes/auth";
import iamRouter from "./routes/iam";
import sharesRouter from "./routes/shares";
import collaborationRouter from "./routes/collaboration";
import notificationsRouter from "./routes/notifications";
import schedulesRouter from "./routes/schedules";
import { attachWsUpgrade } from "./ws/proxy";
import { connect as dbConnect } from "./db";
import { checkContainers } from "./helpers/containerReconciler";
import { startSnapshotScheduler } from "./helpers/snapshotScheduler";
import { startPcScheduler } from "./helpers/pcScheduler";
import { bootstrapIam } from "./helpers/iamService";

// --- App setup ---

const app = express();
const PORT = parseInt(process.env.PORT ?? "3813", 10);

// --- Middleware ---

app.use(cors());
app.use(express.json({ limit: "10mb" }));
// Serve static uploaded files from api/uploads/ under /uploads (e.g. /uploads/avatar/<file>)
app.use("/uploads", express.static(UPLOADS_DIR));
// Fallback for missing avatar files if a default avatar image exists
const defaultAvatarPath = path.join(UPLOADS_DIR, "avatar", "user_avatar.png");
app.use("/uploads/avatar", (_req: Request, res: Response, next: NextFunction): void => {
  if (fs.existsSync(defaultAvatarPath)) {
    res.sendFile(defaultAvatarPath);
    return;
  }
  next();
});
// Keep root-level static serving for legacy screenshot paths in api/uploads/
app.use(express.static(UPLOADS_DIR));

// --- Routes ---

app.use(readinessRouter);
app.use("/api", containersRouter);
app.use("/api", statsRouter);
app.use("/api/container/:identifier/files", filesRouter);
app.use("/api/v1/computers", computersRouter);
app.use("/api/workspaces", workspacesRouter);
app.use("/api", networksRouter);
app.use("/api", historyRouter);
app.use("/api", snapshotsRouter);
app.use("/api", authRouter);
app.use("/api", iamRouter);
app.use("/api", sharesRouter);
app.use("/api", collaborationRouter);
app.use("/api", notificationsRouter);
app.use("/api", schedulesRouter);

// --- Global error handler ---

app.use((err: Error, _req: Request, res: Response, _next: NextFunction): void => {
  console.error("[error]", err.message);
  res.status((err as unknown as { status?: number }).status ?? 500).json({
    success: false,
    error: err.message || "Internal server error",
  });
});

// --- HTTP + WebSocket server ---

const server = http.createServer(app);
server.requestTimeout = 900_000; // Allow up to 15 min for large full-rootfs snapshot/restore calls
const wss = new WebSocketServer({ noServer: true });
attachWsUpgrade(server, wss);

// --- Startup sequence ---
// 1. Connect to the database (creates tables if absent)
// 2. Reconcile DB records against live Docker state (removes orphaned records)
// 3. Start the HTTP server and begin accepting requests

dbConnect()
  .then(() => bootstrapIam())
  .then(() => checkContainers())
  .then(() => {
    startSnapshotScheduler();
    startPcScheduler();
    server.listen(PORT, () => {
      console.log(`vncAPI listening on port ${PORT}`);
    });
  })
  .catch((err: Error) => {
    console.error("[db] connection failed:", err.message);
    process.exit(1);
  });
