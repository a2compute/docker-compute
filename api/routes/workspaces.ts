/**
 * Workspace CRUD routes.
 * Workspaces group containers and persist across server restarts.
 * Mounted at /api/workspaces in index.ts.
 */

import { Router, Request, Response } from "express";
import { Op } from "sequelize";
import { Workspace, Container, PcAccessGrant } from "../db/models";
import { authenticate, requireResourceCreator } from "../middleware/auth";
import { ownsResource } from "../helpers/iamService";
import { dockerRun } from "../helpers/dockerCli";
import { broadcast } from "../ws/broadcast";

const router = Router();

/**
 * `GET /api/workspaces`
 *
 * Lists workspaces owned by the authenticated account (or all workspaces for the
 * system owner), ordered by creation time. Invited collaborator-only principals
 * without an account receive an empty list with `restricted: true`.
 *
 * Auth: `authenticate`.
 * Response: `200 { success: true, workspaces: Array<{ id, name, icon, ownerPrincipalId, uid, containerCount, createdAt }>, restricted?: true }`
 * or `500 { success: false, error: string }`.
 */
router.get("/", authenticate, async (req: Request, res: Response): Promise<void> => {
  if (!req.principal?.isSystemOwner && !req.principal?.hasAccount) {
    res.json({ success: true, workspaces: [], restricted: true });
    return;
  }
  try {
    const whereClause = req.principal.isSystemOwner
      ? {}
      : req.principal.uid
        ? { [Op.or]: [{ uid: req.principal.uid }, { ownerPrincipalId: req.principal.id }] }
        : { ownerPrincipalId: req.principal.id };
    const workspaces = await Workspace.findAll({
      where: whereClause,
      include: [{ model: Container, as: "containers", attributes: ["id"] }],
      order: [["createdAt", "ASC"]],
    });

    const data = workspaces.map((ws) => ({
      id: ws.id,
      name: ws.name,
      icon: ws.icon,
      ownerPrincipalId: ws.ownerPrincipalId,
      uid: ws.uid,
      containerCount: ws.containers?.length ?? 0,
      createdAt: ws.createdAt,
    }));

    res.json({ success: true, workspaces: data });
  } catch (err) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

/** Body accepted by POST /api/workspaces. */
interface CreateWorkspaceBody {
  name?: string;
  icon?: string | null;
}

/**
 * `POST /api/workspaces`
 *
 * Creates a new workspace owned by the authenticated principal and broadcasts
 * a `workspace:created` WebSocket event.
 *
 * Auth: `authenticate`, `requireResourceCreator`.
 * Body: `{ name: string, icon?: string | null }`.
 * Response: `201 { success: true, workspace: Workspace }`,
 * `400 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.post(
  "/",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { name, icon } = (req.body ?? {}) as CreateWorkspaceBody;

      if (!name || !String(name).trim()) {
        res.status(400).json({ success: false, error: "name is required" });
        return;
      }

      const workspace = await Workspace.create({
        name: String(name).trim(),
        icon: icon ?? null,
        ownerPrincipalId: req.principal!.id,
        uid: req.principal?.uid ?? null,
      });

      broadcast("workspace:created", workspace.toJSON());
      res.status(201).json({ success: true, workspace });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `GET /api/workspaces/:id`
 *
 * Retrieves a single owned workspace along with its associated container records.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own the workspace).
 * Path params: `id` — workspace UUID.
 * Response: `200 { success: true, workspace: Workspace }`,
 * `403 { success: false, error: string }`, `404 { success: false, error: string }`,
 * or `500 { success: false, error: string }`.
 */
router.get(
  "/:id",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const workspace = await Workspace.findByPk(String(req.params["id"]), {
        include: [{ model: Container, as: "containers" }],
      });

      if (!workspace) {
        res.status(404).json({ success: false, error: "Workspace not found" });
        return;
      }
      if (!ownsResource(req.principal, workspace.ownerPrincipalId, workspace.uid)) {
        res.status(403).json({ success: false, error: "Forbidden: You do not own this workspace." });
        return;
      }

      res.json({ success: true, workspace });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/** Body accepted by PATCH /api/workspaces/:id. */
interface UpdateWorkspaceBody {
  name?: string;
  icon?: string | null;
}

/**
 * `PATCH /api/workspaces/:id`
 *
 * Updates the `name` and/or `icon` of an owned workspace and broadcasts
 * `workspace:updated`.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own the workspace).
 * Path params: `id` — workspace UUID.
 * Body: `{ name?: string, icon?: string | null }`.
 * Response: `200 { success: true, workspace: Workspace }`,
 * `403 { success: false, error: string }`, `404 { success: false, error: string }`,
 * or `500 { success: false, error: string }`.
 */
router.patch(
  "/:id",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const workspace = await Workspace.findByPk(String(req.params["id"]));

      if (!workspace) {
        res.status(404).json({ success: false, error: "Workspace not found" });
        return;
      }
      if (!ownsResource(req.principal, workspace.ownerPrincipalId, workspace.uid)) {
        res.status(403).json({ success: false, error: "Forbidden: You do not own this workspace." });
        return;
      }

      const { name, icon } = (req.body ?? {}) as UpdateWorkspaceBody;

      if (name !== undefined) workspace.name = String(name).trim();
      if (icon !== undefined) workspace.icon = icon ?? null;

      await workspace.save();
      broadcast("workspace:updated", workspace.toJSON());
      res.json({ success: true, workspace });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `DELETE /api/workspaces/:id`
 *
 * Force-removes all Docker containers assigned to an owned workspace, cleans up
 * their DB records and access grants, deletes the workspace, and broadcasts
 * `container:deleted` and `workspace:deleted` events.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own the workspace).
 * Path params: `id` — workspace UUID.
 * Response: `200 { success: true, message: string }`,
 * `403 { success: false, error: string }`, `404 { success: false, error: string }`,
 * or `500 { success: false, error: string }`.
 */
router.delete(
  "/:id",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const workspace = await Workspace.findByPk(String(req.params["id"]));

      if (!workspace) {
        res.status(404).json({ success: false, error: "Workspace not found" });
        return;
      }
      if (!ownsResource(req.principal, workspace.ownerPrincipalId, workspace.uid)) {
        res.status(403).json({ success: false, error: "Forbidden: You do not own this workspace." });
        return;
      }

      const containers = await Container.findAll({
        where: { workspaceId: workspace.id },
      });

      await Promise.all(
        containers.map(async (c) => {
          const identifier = c.dockerId ?? c.name;
          const activeGrants = await PcAccessGrant.findAll({
            where: { containerName: c.name, revokedAt: null },
            attributes: ["principalId"],
          }).catch(() => []);
          const recipientPrincipalIds = activeGrants.map((g) => g.principalId);

          await dockerRun(["rm", "-f", identifier]).catch(() => {});
          await c.destroy().catch(() => {});
          await PcAccessGrant.destroy({ where: { containerName: c.name } }).catch(() => {});
          broadcast("container:deleted", {
            id: c.uuid ?? c.id,
            name: c.name,
            dockerId: c.dockerId ?? null,
            uid: c.uid ?? workspace.uid ?? null,
            ownerPrincipalId: c.ownerPrincipalId ?? workspace.ownerPrincipalId ?? null,
            recipientPrincipalIds,
          });
        }),
      );

      const deletedId = workspace.id;
      const ownerId = workspace.ownerPrincipalId;
      const ownerUid = workspace.uid;
      await workspace.destroy();
      broadcast("workspace:deleted", {
        id: deletedId,
        uid: ownerUid,
        ownerPrincipalId: ownerId,
      });

      res.json({ success: true, message: `Workspace "${workspace.name}" deleted.` });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

// --- Container assignment sub-routes ---

/**
 * `GET /api/workspaces/:id/containers`
 *
 * Lists all container records currently assigned to an owned workspace.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own the workspace).
 * Path params: `id` — workspace UUID.
 * Response: `200 { success: true, containers: Container[] }`,
 * `403 { success: false, error: string }`, `404 { success: false, error: string }`,
 * or `500 { success: false, error: string }`.
 */
router.get(
  "/:id/containers",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const workspace = await Workspace.findByPk(String(req.params["id"]));
      if (!workspace) {
        res.status(404).json({ success: false, error: "Workspace not found" });
        return;
      }
      if (!ownsResource(req.principal, workspace.ownerPrincipalId, workspace.uid)) {
        res.status(403).json({ success: false, error: "Forbidden: You do not own this workspace." });
        return;
      }

      const containers = await Container.findAll({
        where: { workspaceId: String(req.params["id"]) },
      });
      res.json({ success: true, containers });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `POST /api/workspaces/:id/containers`
 *
 * Assigns an owned container to an owned workspace and broadcasts `container:updated`.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own both the workspace and container).
 * Path params: `id` — workspace UUID.
 * Body: `{ containerId: string }` (container UUID or name).
 * Response: `200 { success: true, container: Container }`,
 * `400 { success: false, error: string }`, `403 { success: false, error: string }`,
 * `404 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.post(
  "/:id/containers",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const workspace = await Workspace.findByPk(String(req.params["id"]));
      if (!workspace) {
        res.status(404).json({ success: false, error: "Workspace not found" });
        return;
      }
      if (!ownsResource(req.principal, workspace.ownerPrincipalId, workspace.uid)) {
        res.status(403).json({ success: false, error: "Forbidden: You do not own this workspace." });
        return;
      }

      const { containerId } = (req.body ?? {}) as { containerId?: string };
      if (!containerId) {
        res.status(400).json({ success: false, error: "containerId is required" });
        return;
      }

      const container = await Container.findOne({
        where: { [Op.or]: [{ uuid: containerId }, { name: containerId }] },
      });
      if (!container) {
        res.status(404).json({ success: false, error: "Container record not found" });
        return;
      }
      if (!ownsResource(req.principal, container.ownerPrincipalId, container.uid)) {
        res.status(403).json({ success: false, error: "Forbidden: You do not own this container." });
        return;
      }

      container.workspaceId = String(req.params["id"]);
      await container.save();
      broadcast("container:updated", container.toJSON());
      res.json({ success: true, container });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `DELETE /api/workspaces/:id/containers/:cid`
 *
 * Unassigns a container from an owned workspace (setting `workspaceId` to `null`)
 * without deleting the container itself, and broadcasts `container:updated`.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own the workspace).
 * Path params:
 * - `id` — workspace UUID.
 * - `cid` — container UUID.
 * Response: `200 { success: true, message: string }`,
 * `403 { success: false, error: string }`, `404 { success: false, error: string }`,
 * or `500 { success: false, error: string }`.
 */
router.delete(
  "/:id/containers/:cid",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const workspace = await Workspace.findByPk(String(req.params["id"]));
      if (!workspace || !ownsResource(req.principal, workspace.ownerPrincipalId, workspace.uid)) {
        res.status(403).json({ success: false, error: "Forbidden: You do not own this workspace." });
        return;
      }

      const container = await Container.findOne({
        where: { uuid: String(req.params["cid"]), workspaceId: String(req.params["id"]) },
      });

      if (!container) {
        res.status(404).json({ success: false, error: "Container not found in this workspace" });
        return;
      }

      container.workspaceId = null;
      await container.save();
      broadcast("container:updated", container.toJSON());
      res.json({ success: true, message: `Container "${container.name}" removed from workspace.` });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

export default router;
