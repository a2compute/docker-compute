/**
 * Shared folder routes — create, list, delete, attach, and detach persistent
 * cross-PC / multi-agent shared volumes.
 *
 * Routes:
 *   GET    /api/shares
 *   POST   /api/shares
 *   DELETE /api/shares/:shareId
 *   POST   /api/shares/:shareId/attach
 *   POST   /api/shares/:shareId/detach
 */

import { Router, Request, Response } from "express";
import { Op } from "sequelize";
import { Container, SharedFolder } from "../db/models";
import { authenticate, requireResourceCreator } from "../middleware/auth";
import {
  attachShareToContainer,
  createSharedFolder,
  deleteSharedFolder,
  detachShareFromContainer,
  listSharedFolders,
} from "../helpers/shareManager";
import {
  ownsResource,
  principalHasPermission,
  resolveCanonicalContainerName,
} from "../helpers/iamService";

const router = Router();

/**
 * Sends a standardized JSON error response for shared folder route failures.
 *
 * @param res - Express response object used to write the JSON error payload.
 * @param err - Caught error value, optionally carrying an HTTP `status` code.
 * @returns Nothing; writes `{ success: false, error }` to `res`.
 */
function sendErr(res: Response, err: unknown): void {
  const e = err as Error & { status?: number };
  res.status(e.status ?? 500).json({
    success: false,
    error: e.message || "Shared folder operation failed.",
  });
}

/**
 * `GET /api/shares`
 *
 * Lists shared folders visible to the authenticated principal. System owners receive
 * all shared folders; other principals receive folders they own or folders mounted on
 * containers where they have `"pc:view"` permission (with mounts filtered to visible PCs).
 *
 * Auth: `authenticate`.
 * Response: `200 { success: true, shares: SharedFolderSummary[] }` or error JSON via `sendErr`.
 */
router.get("/shares", authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const shares = await listSharedFolders();
    if (req.principal?.isSystemOwner) {
      res.json({ success: true, shares });
      return;
    }

    const scopedShares = [];
    for (const s of shares) {
      const isShareOwner = ownsResource(req.principal, s.ownerPrincipalId, s.uid);
      const visibleMounts = [];
      for (const m of s.mounts) {
        const perm = await principalHasPermission(req.principal!, m.containerName, "pc:view");
        if (perm.allowed) visibleMounts.push(m);
      }
      if (isShareOwner || visibleMounts.length > 0) {
        scopedShares.push({ ...s, mounts: visibleMounts });
      }
    }
    res.json({ success: true, shares: scopedShares });
  } catch (err) {
    sendErr(res, err);
  }
});

/**
 * `POST /api/shares`
 *
 * Creates a new persistent shared Docker volume owned by the authenticated principal.
 *
 * Auth: `authenticate`, `requireResourceCreator`.
 * Body: `{ name: string, workspaceId?: string | null }`.
 * Response: `200 { success: true, message: string, share: SharedFolderRecord }`,
 * `400 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.post(
  "/shares",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    const { name, workspaceId } = (req.body ?? {}) as {
      name?: string;
      workspaceId?: string | null;
    };
    if (!name) {
      res.status(400).json({ success: false, error: "name is required." });
      return;
    }

    try {
      const share = await createSharedFolder({
        name,
        workspaceId: workspaceId ?? null,
        createdBy: req.principal?.name ?? null,
        ownerPrincipalId: req.principal!.id,
        uid: req.principal?.uid ?? null,
      });
      res.json({
        success: true,
        message: `Shared folder "${share.name}" created (volume: ${share.volumeName}).`,
        share,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/shares/:shareId/attach`
 *
 * Attaches an owned shared folder volume to an owned container at the specified mount path.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own both the share and the container).
 * Path params: `shareId` — shared folder UUID or name.
 * Body: `{ containerName: string, mode?: "rw" | "ro", mountPath?: string }`.
 * Response: `200 { success: true, message: string, ...result }`,
 * `400 { success: false, error: string }`, `403 { success: false, error: string }`,
 * or error JSON via `sendErr`.
 */
router.post(
  "/shares/:shareId/attach",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    const shareId = String(req.params["shareId"]);
    const { containerName, mode, mountPath } = (req.body ?? {}) as {
      containerName?: string;
      mode?: "rw" | "ro";
      mountPath?: string;
    };

    if (!containerName) {
      res.status(400).json({ success: false, error: "containerName is required." });
      return;
    }

    try {
      const shareRow = await SharedFolder.findOne({
        where: { [Op.or]: [{ id: shareId }, { name: shareId }] },
      });
      if (!shareRow || !ownsResource(req.principal, shareRow.ownerPrincipalId, shareRow.uid)) {
        res.status(403).json({ success: false, error: "Forbidden: You do not own this shared folder." });
        return;
      }

      const canonical = await resolveCanonicalContainerName(containerName);
      const containerRow = await Container.findOne({ where: { name: canonical } });
      if (!containerRow || !ownsResource(req.principal, containerRow.ownerPrincipalId, containerRow.uid)) {
        res.status(403).json({
          success: false,
          error: `Forbidden: You do not own container "${canonical}".`,
        });
        return;
      }

      const result = await attachShareToContainer({
        shareIdentifier: shareId,
        containerIdentifier: canonical,
        mode,
        mountPath,
      });
      res.json({
        success: true,
        message: `Attached share "${result.shareName}" to "${result.containerName}" at ${result.mountPath} (${result.mode}).`,
        ...result,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/shares/:shareId/detach`
 *
 * Detaches an owned shared folder volume from an owned container.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own both the share and the container).
 * Path params: `shareId` — shared folder UUID or name.
 * Body: `{ containerName: string }`.
 * Response: `200 { success: true, message: string, ...result }`,
 * `400 { success: false, error: string }`, `403 { success: false, error: string }`,
 * or error JSON via `sendErr`.
 */
router.post(
  "/shares/:shareId/detach",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    const shareId = String(req.params["shareId"]);
    const { containerName } = (req.body ?? {}) as { containerName?: string };
    if (!containerName) {
      res.status(400).json({ success: false, error: "containerName is required." });
      return;
    }

    try {
      const shareRow = await SharedFolder.findOne({
        where: { [Op.or]: [{ id: shareId }, { name: shareId }] },
      });
      if (!shareRow || !ownsResource(req.principal, shareRow.ownerPrincipalId, shareRow.uid)) {
        res.status(403).json({ success: false, error: "Forbidden: You do not own this shared folder." });
        return;
      }

      const canonical = await resolveCanonicalContainerName(containerName);
      const containerRow = await Container.findOne({ where: { name: canonical } });
      if (!containerRow || !ownsResource(req.principal, containerRow.ownerPrincipalId, containerRow.uid)) {
        res.status(403).json({
          success: false,
          error: `Forbidden: You do not own container "${canonical}".`,
        });
        return;
      }

      const result = await detachShareFromContainer(shareId, canonical);
      res.json({
        success: true,
        message: `Detached share "${result.shareName}" from "${result.containerName}".`,
        ...result,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `DELETE /api/shares/:shareId`
 *
 * Deletes an owned shared folder record and its backing persistent volume.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own the shared folder).
 * Path params: `shareId` — shared folder UUID or name.
 * Response: `200 { success: true, message: string }`,
 * `403 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.delete(
  "/shares/:shareId",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    const shareId = String(req.params["shareId"]);

    try {
      const shareRow = await SharedFolder.findOne({
        where: { [Op.or]: [{ id: shareId }, { name: shareId }] },
      });
      if (!shareRow || !ownsResource(req.principal, shareRow.ownerPrincipalId, shareRow.uid)) {
        res.status(403).json({
          success: false,
          error: "Forbidden: You do not own this shared folder.",
        });
        return;
      }

      await deleteSharedFolder(shareId);
      res.json({ success: true, message: `Shared folder "${shareId}" deleted.` });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

export default router;
