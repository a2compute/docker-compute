/**
 * Advisory Resource Lock routes for same-PC multi-agent coordination.
 *
 * Routes:
 *   GET  /api/container/:identifier/locks
 *   POST /api/container/:identifier/locks/acquire
 *   POST /api/container/:identifier/locks/release
 */

import { Router, Request, Response } from "express";
import { ResourceLease } from "../db/models";
import { authenticate, requirePermission } from "../middleware/auth";
import {
  getGrantForPrincipal,
  resolvePcOwnerUid,
} from "../helpers/iamService";
import { broadcast } from "../ws/broadcast";

const router = Router();

/**
 * Sends a standardized JSON error response for resource lock route failures.
 *
 * @param res - Express response object used to write the JSON error payload.
 * @param err - Caught error value, optionally carrying an HTTP `status` code.
 * @returns Nothing; writes `{ success: false, error }` to `res`.
 */
function sendErr(res: Response, err: unknown): void {
  const e = err as Error & { status?: number };
  res.status(e.status ?? 500).json({
    success: false,
    error: e.message || "Resource lock operation failed.",
  });
}

// --- Advisory Resource Locks (Same-PC Coordination) ---

/**
 * `GET /api/container/:identifier/locks`
 *
 * Lists all active advisory resource leases for a container and prunes any
 * expired lease rows encountered during lookup.
 *
 * Auth: `authenticate`, `requirePermission("pc:view")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, containerName: string, locks: Array<{ id, resource, holderPrincipalId, holderName, expiresAt }> }`
 * or error JSON via `sendErr`.
 */
router.get(
  "/container/:identifier/locks",
  authenticate,
  requirePermission("pc:view"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    try {
      const now = Date.now();
      const rows = await ResourceLease.findAll({ where: { containerName } });
      const active = [];
      for (const r of rows) {
        if (r.expiresAt.getTime() <= now) {
          await r.destroy().catch(() => {});
        } else {
          active.push({
            id: r.id,
            resource: r.resource,
            holderPrincipalId: r.holderPrincipalId,
            holderName: r.holderName,
            expiresAt: r.expiresAt.toISOString(),
          });
        }
      }
      res.json({ success: true, containerName, locks: active });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/container/:identifier/locks/acquire`
 *
 * Acquires or renews an advisory lease on a container resource (such as `"gui"` or
 * a file path) and broadcasts a `lock:updated` WebSocket event.
 *
 * Auth: `authenticate`, `requirePermission("pc:view")`, plus `"pc:gui"` (when locking `"gui"`)
 * or `"pc:files:write"` (for other resources).
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ resource?: string, ttlSeconds?: number }` (defaults: `"gui"`, `60`, clamped `5`–`3600`).
 * Response: `200 { success: true, message: string, lock: { containerName, resource, holderPrincipalId, holderName, expiresAt } }`,
 * `403 { success: false, error: string }`, or `409 { success: false, error: string, lock }`.
 */
router.post(
  "/container/:identifier/locks/acquire",
  authenticate,
  requirePermission("pc:view"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    const { resource = "gui", ttlSeconds = 60 } = (req.body ?? {}) as {
      resource?: string;
      ttlSeconds?: number;
    };

    const cleanResource = String(resource).trim().slice(0, 128) || "gui";
    const requiredScope = cleanResource === "gui" ? "pc:gui" : "pc:files:write";

    try {
      const grant = await getGrantForPrincipal(req.principal!, containerName);
      if (!grant.allowed || !grant.permissions.includes(requiredScope)) {
        res.status(403).json({
          success: false,
          error: `Forbidden: requires "${requiredScope}" to lock "${cleanResource}".`,
        });
        return;
      }

      const safeTtl = Math.max(5, Math.min(3600, Number(ttlSeconds) || 60));
      const expiresAt = new Date(Date.now() + safeTtl * 1000);

      const existing = await ResourceLease.findOne({
        where: { containerName, resource: cleanResource },
      });
      if (
        existing &&
        existing.expiresAt.getTime() > Date.now() &&
        existing.holderPrincipalId !== req.principal!.id
      ) {
        res.status(409).json({
          success: false,
          error: `Resource "${cleanResource}" is locked by ${existing.holderName} until ${existing.expiresAt.toISOString()}.`,
          lock: {
            resource: existing.resource,
            holderPrincipalId: existing.holderPrincipalId,
            holderName: existing.holderName,
            expiresAt: existing.expiresAt.toISOString(),
          },
        });
        return;
      }

      const pcOwnerUid = await resolvePcOwnerUid(containerName, req.principal?.uid ?? null);
      if (existing) {
        await existing.update({
          holderPrincipalId: req.principal!.id,
          holderName: req.principal!.name,
          expiresAt,
          ...(pcOwnerUid && !existing.uid ? { uid: pcOwnerUid } : {}),
        });
      } else {
        await ResourceLease.create({
          containerName,
          resource: cleanResource,
          holderPrincipalId: req.principal!.id,
          holderName: req.principal!.name,
          expiresAt,
          uid: pcOwnerUid,
        });
      }

      const lockInfo = {
        containerName,
        resource: cleanResource,
        holderPrincipalId: req.principal!.id,
        holderName: req.principal!.name,
        expiresAt: expiresAt.toISOString(),
      };
      broadcast("lock:updated", lockInfo);

      res.json({
        success: true,
        message: `Acquired "${cleanResource}" lock on "${containerName}" for ${safeTtl}s.`,
        lock: lockInfo,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/container/:identifier/locks/release`
 *
 * Releases an active advisory resource lock held by the caller (or any lock if
 * the caller is the system owner or has `"pc:iam:admin"`) and broadcasts `lock:released`.
 *
 * Auth: `authenticate`, `requirePermission("pc:view")` (holder or PC IAM admin required to release).
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ resource?: string }` (default: `"gui"`).
 * Response: `200 { success: true, message: string }` or `403 { success: false, error: string }`.
 */
router.post(
  "/container/:identifier/locks/release",
  authenticate,
  requirePermission("pc:view"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    const { resource = "gui" } = (req.body ?? {}) as { resource?: string };
    const cleanResource = String(resource).trim().slice(0, 128) || "gui";

    try {
      const existing = await ResourceLease.findOne({
        where: { containerName, resource: cleanResource },
      });
      if (!existing) {
        res.json({ success: true, message: "No active lock to release." });
        return;
      }

      const grant = await getGrantForPrincipal(req.principal!, containerName);
      const isAdmin =
        req.principal!.isSystemOwner || grant.permissions.includes("pc:iam:admin");

      if (existing.holderPrincipalId !== req.principal!.id && !isAdmin) {
        res.status(403).json({
          success: false,
          error: `Only ${existing.holderName} or a PC admin can release this lock.`,
        });
        return;
      }

      await existing.destroy();
      broadcast("lock:released", { containerName, resource: cleanResource });
      res.json({
        success: true,
        message: `Released "${cleanResource}" lock on "${containerName}".`,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

export default router;
