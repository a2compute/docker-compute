/**
 * Readiness routes.
 * Provides health-check and port-readiness endpoints used by the frontend
 * to determine when a freshly-created container is ready to accept connections.
 *
 * Routes:
 *   GET /health
 *   GET /api/port-ready?port=XXXX
 *   GET /api/container/:identifier/ready?port=XXXX&type=desktop|terminal
 */

import { Router, Request, Response } from "express";
import { validateIdentifier } from "../config";
import { dockerRun } from "../helpers/dockerCli";
import { termPortFor, checkHttpPortReady } from "../helpers/portUtils";
import { authenticate, requirePermission } from "../middleware/auth";
import { Container } from "../db/models";

const router = Router();

/**
 * `GET /health`
 *
 * Basic unauthenticated liveness probe returning server status and process uptime.
 *
 * Auth: none (public).
 * Response: `200 { status: "OK", uptime: number }`.
 */
router.get("/health", (_req: Request, res: Response): void => {
  res.json({ status: "OK", uptime: process.uptime() });
});

/**
 * `GET /api/port-ready`
 *
 * HTTP-probes a non-privileged local host port (`1024`–`65535`) to check whether
 * a service is accepting connections. Invalid or privileged ports return `ready: false`.
 *
 * Auth: `authenticate`.
 * Query params: `port` — TCP port number in the range `1024`–`65535`.
 * Response: `200 { success: true, ready: boolean }`.
 */
router.get(
  "/api/port-ready",
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    const port = parseInt(String(req.query.port), 10);

    if (isNaN(port) || port < 1024 || port > 65535) {
      res.json({ success: true, ready: false });
      return;
    }

    const ready = await checkHttpPortReady(port);
    res.json({ success: true, ready });
  },
);

/**
 * `GET /api/container/:identifier/ready`
 *
 * Checks whether a container's VNC (`desktop`) or ttyd (`terminal`) HTTP port is
 * accepting connections, falling back to `docker inspect` when `port` is omitted.
 * Clears the DB record's `pending` flag once the container responds as ready.
 *
 * Auth: `authenticate`, `requirePermission("pc:view")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Query params:
 * - `port` (optional integer `1024`–`65535`) — host VNC port to probe directly.
 * - `type` (optional `"desktop" | "terminal"`) — when `"terminal"`, probes the derived terminal port with VNC fallback.
 * Response: `200 { success: true, ready: boolean }`.
 */
router.get(
  "/api/container/:identifier/ready",
  authenticate,
  requirePermission("pc:view"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier =
      req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    const portParam = parseInt(String(req.query.port), 10);
    const isTerminal = req.query.type === "terminal";

    const clearPending = (): void => {
      Container.update(
        { pending: false },
        { where: { name: identifier } },
      ).catch(() => {});
    };

    if (!isNaN(portParam) && portParam >= 1024 && portParam <= 65535) {
      const targetPort = isTerminal ? termPortFor(portParam) : portParam;

      const ready = await checkHttpPortReady(targetPort);
      // For terminal containers: fall back to checking the VNC port when the
      // term port is not ready yet (ttyd starts slightly later than VNC).
      if (!ready && isTerminal) {
        const fallback = await checkHttpPortReady(portParam);
        if (fallback) clearPending();
        res.json({ success: true, ready: fallback });
        return;
      }

      if (ready) clearPending();
      res.json({ success: true, ready });
      return;
    }

    // Port not provided — resolve it from docker inspect without shell interpolation
    try {
      const stdout = await dockerRun([
        "inspect",
        "--format",
        '{{(index (index .NetworkSettings.Ports "6080/tcp") 0).HostPort}}',
        identifier,
      ]);

      const hostPort = parseInt(stdout.trim(), 10);
      if (isNaN(hostPort) || hostPort < 1 || hostPort > 65535) {
        res.json({ success: true, ready: false });
        return;
      }

      const ready = await checkHttpPortReady(hostPort);
      if (ready) clearPending();
      res.json({ success: true, ready });
    } catch {
      res.json({ success: true, ready: false });
    }
  },
);

export default router;
