/**
 * Container snapshot & restore routes.
 *
 * Routes:
 *   GET    /api/container/:identifier/snapshots
 *   POST   /api/container/:identifier/snapshots
 *   GET    /api/container/:identifier/snapshots/:snapshotId/preview
 *   POST   /api/container/:identifier/snapshots/:snapshotId/restore
 *   DELETE /api/container/:identifier/snapshots/:snapshotId
 */

import { Router, Request, Response } from "express";
import { validateIdentifier, SNAPSHOT_ID_REGEX } from "../config";
import { authenticate, requirePermission } from "../middleware/auth";
import {
  createSnapshot,
  listSnapshots,
  restoreSnapshot,
  deleteSnapshot,
  previewSnapshot,
} from "../helpers/snapshotManager";

const router = Router();

/**
 * Sends a standardized JSON error response for snapshot route failures.
 *
 * @param res - Express response object used to write the JSON error payload.
 * @param err - Caught error value, optionally carrying an HTTP `status` code.
 * @returns Nothing; writes `{ success: false, error }` to `res`.
 */
function sendError(res: Response, err: unknown): void {
  const e = err as Error & { status?: number };
  res.status(e.status ?? 500).json({
    success: false,
    error: e.message || "Snapshot operation failed.",
  });
}

/**
 * `GET /api/container/:identifier/snapshots`
 *
 * Lists all snapshots stored in the target container's persistent snapshot volume.
 *
 * Auth: `authenticate`, `requirePermission("pc:snapshots:read")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, ...result }` (snapshot list & repository metadata)
 * or error JSON via `sendError`.
 */
router.get(
  "/container/:identifier/snapshots",
  authenticate,
  requirePermission("pc:snapshots:read"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      const result = await listSnapshots(identifier);
      res.json({ success: true, ...result });
    } catch (err) {
      sendError(res, err);
    }
  },
);

/**
 * `POST /api/container/:identifier/snapshots`
 *
 * Creates a manual snapshot of the container's files and configs (default) or full system.
 *
 * Auth: `authenticate`, `requirePermission("pc:snapshots:write")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ title?: string, fullSystem?: boolean }`.
 * Response: `200 { success: true, message: string, snapshot: SnapshotRecord }`,
 * `400 { success: false, error: string }`, or error JSON via `sendError`.
 */
router.post(
  "/container/:identifier/snapshots",
  authenticate,
  requirePermission("pc:snapshots:write"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    const { title, fullSystem } = (req.body ?? {}) as {
      title?: string;
      fullSystem?: boolean;
    };
    if (title !== undefined && typeof title !== "string") {
      res.status(400).json({ success: false, error: "title must be a string." });
      return;
    }
    if (fullSystem !== undefined && typeof fullSystem !== "boolean") {
      res.status(400).json({ success: false, error: "fullSystem must be a boolean." });
      return;
    }

    try {
      const snapshot = await createSnapshot(identifier, {
        title,
        kind: "manual",
        fullSystem: Boolean(fullSystem),
      });
      res.json({
        success: true,
        message: `Snapshot ${snapshot.id} (${snapshot.title}, ${snapshot.scope}) created for "${identifier}".`,
        snapshot,
      });
    } catch (err) {
      sendError(res, err);
    }
  },
);

/**
 * `POST /api/container/:identifier/snapshots/:snapshotId/restore`
 *
 * Captures an automatic pre-restore snapshot, stages the chosen snapshot for
 * pre-boot restore, and restarts the container into that snapshot.
 *
 * Auth: `authenticate`, `requirePermission("pc:snapshots:restore")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `snapshotId` — 6–64 character hexadecimal snapshot ID.
 * Response: `200 { success: true, message: string, ...result }`,
 * `400 { success: false, error: string }`, or error JSON via `sendError`.
 */
router.post(
  "/container/:identifier/snapshots/:snapshotId/restore",
  authenticate,
  requirePermission("pc:snapshots:restore"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const snapshotId = String(req.params["snapshotId"]);
    if (!validateIdentifier(identifier, res)) return;

    if (!SNAPSHOT_ID_REGEX.test(snapshotId)) {
      res.status(400).json({
        success: false,
        error: "Invalid snapshot ID. Must be a 6-64 character hexadecimal ID.",
      });
      return;
    }

    try {
      const result = await restoreSnapshot(identifier, snapshotId);
      res.json({
        success: true,
        message:
          `Container "${result.containerName}" restored to snapshot ${result.restoredSnapshotId} ` +
          `(pre-restore state saved as ${result.preRestoreSnapshot.id}).`,
        ...result,
      });
    } catch (err) {
      sendError(res, err);
    }
  },
);

/**
 * `GET /api/container/:identifier/snapshots/:snapshotId/preview`
 *
 * Returns statistics, diff summary, and a `/root` file listing preview for a snapshot.
 *
 * Auth: `authenticate`, `requirePermission("pc:snapshots:read")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `snapshotId` — 6–64 character hexadecimal snapshot ID.
 * Response: `200 { success: true, ...result }`,
 * `400 { success: false, error: string }`, or error JSON via `sendError`.
 */
router.get(
  "/container/:identifier/snapshots/:snapshotId/preview",
  authenticate,
  requirePermission("pc:snapshots:read"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const snapshotId = String(req.params["snapshotId"]);
    if (!validateIdentifier(identifier, res)) return;

    if (!SNAPSHOT_ID_REGEX.test(snapshotId)) {
      res.status(400).json({
        success: false,
        error: "Invalid snapshot ID. Must be a 6-64 character hexadecimal ID.",
      });
      return;
    }

    try {
      const result = await previewSnapshot(identifier, snapshotId);
      res.json({ success: true, ...result });
    } catch (err) {
      sendError(res, err);
    }
  },
);

/**
 * `DELETE /api/container/:identifier/snapshots/:snapshotId`
 *
 * Deletes a single snapshot from the container's snapshot repository and database metadata.
 *
 * Auth: `authenticate`, `requirePermission("pc:snapshots:delete")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `snapshotId` — 6–64 character hexadecimal snapshot ID.
 * Response: `200 { success: true, message: string, ...result }`,
 * `400 { success: false, error: string }`, or error JSON via `sendError`.
 */
router.delete(
  "/container/:identifier/snapshots/:snapshotId",
  authenticate,
  requirePermission("pc:snapshots:delete"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const snapshotId = String(req.params["snapshotId"]);
    if (!validateIdentifier(identifier, res)) return;

    if (!SNAPSHOT_ID_REGEX.test(snapshotId)) {
      res.status(400).json({
        success: false,
        error: "Invalid snapshot ID. Must be a 6-64 character hexadecimal ID.",
      });
      return;
    }

    try {
      const result = await deleteSnapshot(identifier, snapshotId);
      res.json({
        success: true,
        message: `Snapshot ${result.deletedSnapshotId} deleted for "${result.containerName}".`,
        ...result,
      });
    } catch (err) {
      sendError(res, err);
    }
  },
);

export default router;
