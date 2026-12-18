/**
 * Container stats and log streaming routes.
 *
 * Routes:
 *   GET /api/container/:identifier/stats        - single snapshot of docker stats
 *   GET /api/container/:identifier/logs/stream  - SSE stream of docker logs --follow
 */

import { spawn } from "child_process";
import { Router, Request, Response } from "express";
import { validateIdentifier } from "../config";
import { dockerRun } from "../helpers/dockerCli";
import { authenticate, requirePermission } from "../middleware/auth";

const router = Router();

/** Shape returned by `docker stats --no-stream --format json`. */
interface DockerStats {
  cpu: string;
  mem: string;
  memPerc: string;
  netIO: string;
  blockIO: string;
  pids: string;
}

/**
 * `GET /api/container/:identifier/stats`
 *
 * Returns a single point-in-time snapshot of CPU, memory, network I/O, block I/O,
 * and PID count for the target container using `docker stats --no-stream`.
 *
 * Auth: `authenticate`, `requirePermission("pc:view")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, stats: DockerStats }` or `500 { success: false, error: string }`.
 */
router.get(
  "/container/:identifier/stats",
  authenticate,
  requirePermission("pc:view"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier =
      req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    const fmt =
      '{"cpu":"{{.CPUPerc}}","mem":"{{.MemUsage}}","memPerc":"{{.MemPerc}}","netIO":"{{.NetIO}}","blockIO":"{{.BlockIO}}","pids":"{{.PIDs}}"}';

    try {
      const stdout = await dockerRun([
        "stats",
        identifier,
        "--no-stream",
        "--format",
        fmt,
      ]);
      const stats: DockerStats = JSON.parse(stdout.trim());
      res.json({ success: true, stats });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: (err as Error).message || "docker stats failed",
      });
    }
  },
);

/**
 * `GET /api/container/:identifier/logs/stream`
 *
 * Streams live container stdout/stderr logs over Server-Sent Events (`text/event-stream`)
 * using `docker logs --follow --timestamps`.
 *
 * Auth: `authenticate`, `requirePermission("pc:view")` (supports `?token=` for `EventSource`).
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Query params: `tail` (optional integer, default `80`, max `500`) — historical lines sent on connect.
 * Response (SSE JSON frames):
 * - `{ line: string, stream: "stdout" | "stderr" }` — a single timestamped log line
 * - `{ type: "end" }` — emitted when the container log stream closes
 * - `{ type: "error", message: string }` — emitted on spawn failure
 */
router.get(
  "/container/:identifier/logs/stream",
  authenticate,
  requirePermission("pc:view"),
  (req: Request, res: Response): void => {
    const identifier =
      req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    const tail = Math.min(parseInt(String(req.query.tail), 10) || 80, 500);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();
    res.socket?.setNoDelay(true);

    const send = (obj: object): void => {
      res.write(`data: ${JSON.stringify(obj)}\n\n`);
    };

    const proc = spawn(
      "docker",
      [
        "logs",
        "--follow",
        "--tail",
        String(tail),
        "--timestamps",
        identifier,
      ],
      { windowsHide: true },
    );

    const handleLines =
      (stream: "stdout" | "stderr") =>
      (chunk: Buffer): void => {
        for (const line of chunk.toString().split("\n")) {
          if (line.trim()) send({ line, stream });
        }
      };

    proc.stdout.on("data", handleLines("stdout"));
    proc.stderr.on("data", handleLines("stderr"));

    proc.on("close", () => {
      send({ type: "end" });
      res.end();
    });

    proc.on("error", (err) => {
      send({ type: "error", message: err.message });
      res.end();
    });

    // Kill the process only when the client actually disconnects
    res.on("close", () => {
      if (!res.writableEnded) proc.kill();
    });
  },
);

export default router;
