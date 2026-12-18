/**
 * Container lifecycle routes.
 * All Docker interaction is delegated to helpers/docker.ts.
 * Route handlers are responsible only for input validation and HTTP response shaping.
 *
 * Routes:
 *   POST   /api/start-container
 *   POST   /api/start-containers-batch
 *   GET    /api/containers
 *   POST   /api/container/clone
 *   POST   /api/container/:identifier/pause
 *   POST   /api/container/:identifier/unpause
 *   POST   /api/container/:identifier/start
 *   POST   /api/container/:identifier/stop
 *   POST   /api/container/:identifier/restart
 *   DELETE /api/container/:identifier
 *   POST   /api/container/:identifier/bash
 *   POST   /api/container/:identifier/exec
 *   POST   /api/container/:identifier/streambash
 */

import { spawn } from "child_process";
import { Router, Request, Response } from "express";
import { validateIdentifier, validateName } from "../config";
import {
  runSingleContainer,
  startBatchContainers,
  cloneContainer,
  resumeContainer,
  inspectContainerVolumes,
  removeDockerVolume,
  snapshotVolumeNameFor,
  spawnDocker,
  dockerRun,
} from "../helpers/docker";
import {
  registerSnapshotRepoForContainer,
  scheduleInitialSnapshot,
  deleteSnapshotMetadata,
} from "../helpers/snapshotManager";
import {
  Container,
  Workspace,
  PcAccessGrant,
  PcInvite,
  SharedFolderMount,
  ResourceLease,
  Notification,
  PcSchedule,
} from "../db/models";
import { authenticate, requirePermission, requireResourceCreator } from "../middleware/auth";
import {
  auditAgentFromReq,
  getGrantForPrincipal,
  ownsResource,
  resolveCanonicalContainerName,
} from "../helpers/iamService";
import { broadcast } from "../ws/broadcast";
import { logActivity, deleteHistory } from "../helpers/activityLogger";
import type { ContainerResult } from "../types";

const router = Router();

// --- Serialization lock ---
// Ensures batch creation and clone never race on port allocation.
let _containerCreationLock: Promise<void> = Promise.resolve();

// --- Request body types ---

interface StartContainerBody {
  name?: string;
  port?: string | number;
  type?: string;
  imageName?: string;
  password?: string;
  width?: string | number;
  height?: string | number;
  count?: string | number;
  numberOfPCs?: string | number;
  workspaceId?: string | null;
}

// --- POST /api/start-container ---

/**
 * `POST /api/start-container`
 *
 * Starts a single container bound to an explicit host port, persists its DB record,
 * registers its snapshot repository, schedules an initial snapshot, and broadcasts
 * `container:created`. Delegates to the SSE batch handler (`handleBatch`) when `port`
 * is omitted or when `count`/`numberOfPCs` > 1.
 *
 * Auth: `authenticate`, `requireResourceCreator`.
 * Body: `StartContainerBody` (`{ name?, port?, type?, imageName?, password?, width?, height?, count?, numberOfPCs?, workspaceId? }`).
 * Response:
 * - Single explicit port: `200 { success: true, containerId: string, containers: ContainerResult[], message: string }`
 * - Delegated batch: `text/event-stream` SSE events (`container`, `done`, `error`)
 * - Errors: `400 { success: false, error: string }` or `500 { success: false, error: string }`.
 */
router.post(
  "/start-container",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    const body = req.body as StartContainerBody;
    const count = parseInt(String(body.count ?? body.numberOfPCs ?? 1), 10);
    const { port } = body;
    let { workspaceId } = body;

    // Verify the workspaceId exists AND belongs to the caller
    if (workspaceId) {
      const ws = await Workspace.findByPk(workspaceId);
      if (!ws || !ownsResource(req.principal, ws.ownerPrincipalId, ws.uid)) {
        workspaceId = null;
      }
    }

    if (!port || (!isNaN(count) && count > 1)) {
      handleBatch(
        body,
        res,
        req.principal!.id,
        req.principal!.isSystemOwner,
        req.principal?.uid ?? null,
      );
      return;
    }

    const parsedPort = parseInt(String(port), 10);
    if (isNaN(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      res.status(400).json({ success: false, error: "Invalid port. Must be 1-65535." });
      return;
    }

    const finalName =
      body.name?.trim() ? body.name.trim() : `Computer-${parsedPort}`;
    if (!validateName(finalName, res)) return;

    try {
      const result = await runSingleContainer({
        port: parsedPort,
        name: finalName,
        type: (body.type as "desktop" | "terminal") ?? "desktop",
        imageName: body.imageName,
        password: body.password,
        width: body.width,
        height: body.height,
      });

      // Persist container record in the database
      const dbRecord = await Container.create({
        dockerId: result.containerId,
        name: result.name,
        hostname: req.hostname || "localhost",
        port: result.port,
        termPort: result.termPort,
        audioPort: result.audioPort ?? null,
        password: result.password,
        type: result.type,
        pending: true,
        width: result.width ?? 1024,
        height: result.height ?? 768,
        workspaceId: workspaceId ?? null,
        snapshotVolume: result.snapshotVolume ?? null,
        ownerPrincipalId: req.principal!.id,
        uid: req.principal?.uid ?? null,
      }).catch(() => null); // DB write failures must not break the HTTP response

      await registerSnapshotRepoForContainer(result.name, result.snapshotVolume).catch(() => {});
      scheduleInitialSnapshot(result.name);

      if (dbRecord) broadcast("container:created", dbRecord.toJSON());

      res.json({
        success: true,
        containerId: result.containerId,
        containers: [result],
        message: `Container ${finalName} started.`,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

// --- POST /api/start-containers-batch ---

/**
 * `POST /api/start-containers-batch`
 *
 * Creates one or more containers with automatic host port allocation, streaming
 * each created container record as a Server-Sent Event (`text/event-stream`) as
 * soon as it is provisioned.
 *
 * Auth: `authenticate`, `requireResourceCreator`.
 * Body: `StartContainerBody` (`{ name?, type?, imageName?, password?, width?, height?, count?, numberOfPCs?, workspaceId? }`).
 * Response (SSE JSON frames):
 * - `{ type: "container", data: Container }` — emitted per created container
 * - `{ type: "done", total: number }` — emitted when all containers finish
 * - `{ type: "error", error: string }` — emitted on creation failure
 */
router.post(
  "/start-containers-batch",
  authenticate,
  requireResourceCreator,
  (req: Request, res: Response): void => {
    handleBatch(
      req.body as StartContainerBody,
      res,
      req.principal!.id,
      req.principal!.isSystemOwner,
      req.principal?.uid ?? null,
    );
  },
);

/**
 * Shared SSE batch creation handler used by both `POST /api/start-container`
 * (when auto-allocating ports or spawning multiple PCs) and `POST /api/start-containers-batch`.
 * Flushes SSE headers immediately, serializes creation behind `_containerCreationLock`
 * to prevent port-allocation races, resolves or creates the owner's workspace,
 * persists each container record, registers snapshots, and streams SSE frames.
 *
 * @param body - Container creation parameters from the incoming request body.
 * @param res - Express response object upgraded to a `text/event-stream` SSE stream.
 * @param ownerPrincipalId - Principal UUID that will own the created container(s) and default workspace.
 * @param isSystemOwner - Whether the caller is a system owner allowed to target any existing workspace.
 * @param ownerUid - Optional numeric `UserAccount` ID of the owning user.
 * @returns Promise that resolves once all containers are processed and the SSE stream is ended.
 */
async function handleBatch(
  body: StartContainerBody,
  res: Response,
  ownerPrincipalId: string,
  isSystemOwner = false,
  ownerUid: number | null = null,
): Promise<void> {
  const width = parseInt(String(body.width), 10) || 1024;
  const height = parseInt(String(body.height), 10) || 768;
  let workspaceId: string | null = body.workspaceId ?? null;

  // Flush SSE headers immediately so the client stays connected while waiting for the lock
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  res.socket?.setNoDelay(true);

  const send = (obj: object): void => {
    res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  // Acquire the creation lock
  const prev = _containerCreationLock;
  let release!: () => void;
  _containerCreationLock = new Promise<void>((r) => { release = r; });
  await prev;

  try {
    // Resolve workspace belonging to this caller
    if (workspaceId) {
      const ws = await Workspace.findByPk(workspaceId);
      if (
        !ws ||
        (!isSystemOwner &&
          ws.ownerPrincipalId !== ownerPrincipalId &&
          !(ownerUid && ws.uid === ownerUid))
      ) {
        workspaceId = null;
      }
    }
    if (!workspaceId) {
      const workspace = await Workspace.findOne({ where: { ownerPrincipalId } });
      if (workspace) {
        workspaceId = workspace.id;
      } else {
        const created = await Workspace.create({
          name: "Default",
          ownerPrincipalId,
          uid: ownerUid,
        });
        workspaceId = created.id;
        broadcast("workspace:created", created.toJSON());
      }
    }

    const result = await startBatchContainers({
      ...body,
      width,
      height,
      onContainer: async (c: ContainerResult) => {
        const record = await Container.create({
          dockerId: c.containerId,
          name: c.name,
          hostname: c.hostname ?? "localhost",
          port: c.port,
          termPort: c.termPort,
          audioPort: c.audioPort ?? null,
          password: c.password,
          type: c.type,
          pending: true,
          width: c.width ?? width,
          height: c.height ?? height,
          workspaceId: workspaceId ?? null,
          snapshotVolume: c.snapshotVolume ?? null,
          ownerPrincipalId,
          uid: ownerUid,
        });
        await registerSnapshotRepoForContainer(c.name, c.snapshotVolume).catch(() => {});
        scheduleInitialSnapshot(c.name);
        broadcast("container:created", record.toJSON());
        send({ type: "container", data: record.toJSON() });
      },
    });

    release();
    send({ type: "done", total: result.containers.length });
    res.end();
  } catch (err) {
    release();
    send({ type: "error", error: (err as Error).message });
    res.end();
  }
}

// --- GET /api/containers ---

/** Shape returned by `docker inspect` for a single container's port bindings. */
interface PortBinding { HostPort: string }
interface InspectedContainer {
  Id: string;
  Name: string;
  State: { Status: string };
  Config: { Image: string; Env: string[] };
  HostConfig: { PortBindings: Record<string, PortBinding[] | undefined> };
}

/**
 * `GET /api/containers`
 *
 * Lists all Docker containers merged with authoritative database metadata (ports,
 * workspace assignment, ownership, geometry, and live status). Non-system-owner
 * principals receive only containers they own or have an active access grant for,
 * annotated with `isCollab`, `myRole`, and `myPermissions`.
 *
 * Auth: `authenticate`.
 * Response: `200 { success: true, containers: Array<Record<string, unknown>> }`
 * or `500 { success: false, error: string }`.
 */
router.get("/containers", authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const stdout = await dockerRun(["ps", "-a", "-q"]);
    const ids = stdout.split(/\s+/).filter(Boolean);
    if (ids.length === 0) {
      res.json({ success: true, containers: [] });
      return;
    }

    const inspectOut = await dockerRun(["inspect", ...ids]);
    const inspected: InspectedContainer[] = JSON.parse(inspectOut);

    // Build a minimal map from Docker inspect data
    const dockerMap = new Map<string, {
      dockerId: string;
      image: string;
      status: string;
      port: number | null;
      termPort: number | null;
      geometry: string | null;
    }>();

    for (const c of inspected) {
      const name = c.Name.startsWith("/") ? c.Name.slice(1) : c.Name;
      const bindings = c.HostConfig?.PortBindings ?? {};
      dockerMap.set(name, {
        dockerId: c.Id.substring(0, 12),
        image: c.Config.Image,
        status: c.State.Status,
        port: parseInt(bindings["6080/tcp"]?.[0]?.HostPort ?? "", 10) || null,
        termPort: parseInt(bindings["7080/tcp"]?.[0]?.HostPort ?? "", 10) || null,
        geometry:
          c.Config.Env.find((e) => e.startsWith("VNC_RESOLUTION="))?.split("=")[1] ?? null,
      });
    }

    // Fetch DB records for all discovered names in one query
    const names = [...dockerMap.keys()];
    const dbRows = await Container.findAll({ where: { name: names } });
    const dbMap = new Map(dbRows.map((r) => [r.name, r]));

    // Merge — DB fields are authoritative; Docker fills in status + ports for pre-DB rows
    let containers = names.map((name) => {
      const d = dockerMap.get(name)!;
      const db = dbMap.get(name);
      return {
        id: db?.uuid ?? d.dockerId,
        numericId: db?.id ?? null,
        dockerId: d.dockerId,
        name,
        hostname: db?.hostname ?? "localhost",
        port: db?.port ?? d.port,
        termPort: db?.termPort ?? d.termPort,
        audioPort: db?.audioPort ?? null,
        password: db?.password ?? "",
        type: db?.type ?? (d.port ? "desktop" : "terminal"),
        pending: db?.pending ?? false,
        workspaceId: db?.workspaceId ?? null,
        ownerPrincipalId: db?.ownerPrincipalId ?? null,
        uid: db?.uid ?? null,
        isOwner: ownsResource(req.principal, db?.ownerPrincipalId, db?.uid),
        isCollab: false,
        width: db?.width ?? null,
        height: db?.height ?? null,
        geometry:
          db?.width && db?.height ? `${db.width}x${db.height}` : d.geometry,
        status: d.status,
        image: d.image,
      };
    });

    // Non-system-owner principals only see their own PCs or PCs explicitly granted to them
    if (req.principal && !req.principal.isSystemOwner) {
      const filtered = [];
      for (const c of containers) {
        const grant = await getGrantForPrincipal(req.principal, c.name);
        if (grant.allowed) {
          filtered.push({
            ...c,
            isCollab: grant.viaGrant,
            myRole: grant.role,
            myPermissions: grant.permissions,
          });
        }
      }
      containers = filtered;
    }

    res.json({ success: true, containers });
  } catch (e) {
    res.status(500).json({ success: false, error: (e as Error).message });
  }
});

// --- POST /api/container/clone ---

/**
 * `POST /api/container/clone`
 *
 * Commits an owned source container to an image, launches a new container from that
 * image serialized behind `_containerCreationLock`, persists the new DB record,
 * registers its snapshot repo, and broadcasts `container:created`.
 *
 * Auth: `authenticate`, `requireResourceCreator` (caller must own the source container).
 * Body: `{ source: string, name: string, port?: number | null, modelType?: string, workspaceId?: string | null }`.
 * Response: `200 { success: true, message: string, data: Container | ContainerResult }`,
 * `400`, `403`, or `500 { success: false, error: string }`.
 */
router.post(
  "/container/clone",
  authenticate,
  requireResourceCreator,
  async (req: Request, res: Response): Promise<void> => {
    const { source, name, port, modelType } = req.body as {
      source?: string;
      name?: string;
      port?: number | null;
      modelType?: string;
      workspaceId?: string | null;
    };
    let { workspaceId } = req.body as { workspaceId?: string | null };

    if (!source || !name) {
      res.status(400).json({
        success: false,
        error: "Source container and new container name are required.",
      });
      return;
    }

    const canonicalSource = await resolveCanonicalContainerName(source);
    const srcRow = await Container.findOne({ where: { name: canonicalSource } });
    if (!ownsResource(req.principal, srcRow?.ownerPrincipalId, srcRow?.uid)) {
      res.status(403).json({
        success: false,
        error: `Forbidden: You do not own "${canonicalSource}".`,
      });
      return;
    }

    if (workspaceId) {
      const ws = await Workspace.findByPk(workspaceId);
      if (!ws || !ownsResource(req.principal, ws.ownerPrincipalId, ws.uid)) {
        workspaceId = null;
      }
    }
    if (!validateName(name, res)) return;

    // Serialize with batch creation to prevent port allocation races
    const prev = _containerCreationLock;
    let release!: () => void;
    _containerCreationLock = new Promise<void>((r) => { release = r; });
    await prev;

    try {
      const result = await cloneContainer(source, name, port, modelType ?? "desktop");
      const dbRecord = await Container.create({
        dockerId: result.containerId,
        name: result.name,
        hostname: "localhost",
        port: result.port,
        termPort: result.termPort,
        audioPort: result.audioPort ?? null,
        password: result.password,
        type: result.type,
        pending: true,
        workspaceId: workspaceId ?? null,
        snapshotVolume: result.snapshotVolume ?? null,
        ownerPrincipalId: req.principal!.id,
        uid: req.principal?.uid ?? null,
      }).catch(() => null);

      await registerSnapshotRepoForContainer(result.name, result.snapshotVolume).catch(() => {});
      scheduleInitialSnapshot(result.name);

      if (dbRecord) broadcast("container:created", dbRecord.toJSON());
      release();

      res.json({
        success: true,
        message: `Container cloned as "${result.name}".`,
        data: dbRecord ? dbRecord.toJSON() : result,
      });
    } catch (err) {
      release();
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

// --- Lifecycle routes ---

/**
 * `POST /api/container/:identifier/pause`
 *
 * Pauses a running container via `docker pause` and broadcasts `container:updated`.
 *
 * Auth: `authenticate`, `requirePermission("pc:lifecycle")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, message: string }` or `500 { success: false, error: string }`.
 */
router.post(
  "/container/:identifier/pause",
  authenticate,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      await dockerRun(["pause", identifier]);
      broadcast("container:updated", { name: identifier, status: "paused" });
      res.json({ success: true, message: `Container ${identifier} paused successfully.` });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `POST /api/container/:identifier/unpause`
 *
 * Unpauses a paused container or starts a stopped container via `resumeContainer`
 * and broadcasts `container:updated` with `status: "running"`.
 *
 * Auth: `authenticate`, `requirePermission("pc:lifecycle")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, ...result }` or `500 { success: false, error: string }`.
 */
router.post(
  "/container/:identifier/unpause",
  authenticate,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      const result = await resumeContainer(identifier);
      broadcast("container:updated", { name: identifier, status: "running" });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `POST /api/container/:identifier/start`
 *
 * Resumes a paused or stopped container via `resumeContainer` and broadcasts
 * `container:updated` with `status: "running"`.
 *
 * Auth: `authenticate`, `requirePermission("pc:lifecycle")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, ...result }` or `404 { success: false, error: string }`.
 */
router.post(
  "/container/:identifier/start",
  authenticate,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      const result = await resumeContainer(identifier);
      broadcast("container:updated", { name: identifier, status: "running" });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(404).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `POST /api/container/:identifier/stop`
 *
 * Stops a running container via `docker stop` and broadcasts `container:updated`
 * with `status: "stopped"`.
 *
 * Auth: `authenticate`, `requirePermission("pc:lifecycle")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, message: "Container stopped successfully." }`
 * or `500 { success: false, error: string }`.
 */
router.post(
  "/container/:identifier/stop",
  authenticate,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);

    try {
      await dockerRun(["stop", identifier]);
      broadcast("container:updated", { name: identifier, status: "stopped" });
      res.json({ success: true, message: "Container stopped successfully." });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `POST /api/container/:identifier/restart`
 *
 * Restarts a container via `docker restart` and broadcasts `container:updated`
 * with `status: "running"` and `action: "restarted"`.
 *
 * Auth: `authenticate`, `requirePermission("pc:lifecycle")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, message: "Container restarted successfully." }`
 * or `500 { success: false, error: string }`.
 */
router.post(
  "/container/:identifier/restart",
  authenticate,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);

    try {
      await dockerRun(["restart", identifier]);
      broadcast("container:updated", { name: identifier, status: "running", action: "restarted" });
      res.json({ success: true, message: "Container restarted successfully." });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `DELETE /api/container/:identifier`
 *
 * Force-removes an owned container along with its DB record, activity history,
 * grants, invites, mounts, leases, schedules, and pending invite notifications,
 * broadcasting `container:deleted` and `notification:updated`. Retains attached
 * snapshot volumes by default unless `?all=true` (or body `{ all: true }`) is set.
 * Treats `"No such container"` idempotently as success.
 *
 * Auth: `authenticate`, `requireResourceCreator`, `requirePermission("pc:lifecycle")` (owner required).
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Query params: `all` (optional `"true" | "1"`) — also delete attached volumes and snapshot metadata.
 * Body: `{ all?: boolean }`.
 * Response: `200 { success: true, message: string, deletedVolumes: string[], volumesRetained: boolean }`,
 * `403 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.delete(
  "/container/:identifier",
  authenticate,
  requireResourceCreator,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    const ownerCheckRow = await Container.findOne({ where: { name: identifier } }).catch(() => null);
    if (!ownsResource(req.principal, ownerCheckRow?.ownerPrincipalId, ownerCheckRow?.uid)) {
      res.status(403).json({
        success: false,
        error: `Forbidden: Only the owner of "${identifier}" can delete it.`,
      });
      return;
    }

    const deleteAll =
      req.query.all === "true" ||
      req.query.all === "1" ||
      (req.body as { all?: boolean } | undefined)?.all === true;

    try {
      const inspected = await inspectContainerVolumes(identifier);
      const canonicalName = inspected.exists ? inspected.name : identifier;

      let containerRemoved = false;
      if (inspected.exists) {
        const rmRes = await spawnDocker(["rm", "-f", identifier]);
        if (rmRes.exitCode !== 0 && !rmRes.stderr.toLowerCase().includes("no such container")) {
          res.status(500).json({
            success: false,
            error: rmRes.stderr || `Failed to remove container ${identifier}.`,
          });
          return;
        }
        containerRemoved = true;
      }

      deleteHistory(canonicalName);
      const found = await Container.findOne({ where: { name: canonicalName } }).catch(() => null);
      const uuid = found?.uuid ?? ownerCheckRow?.uuid ?? null;
      const dockerId = found?.dockerId ?? ownerCheckRow?.dockerId ?? null;
      const ownerUid = found?.uid ?? ownerCheckRow?.uid ?? req.principal?.uid ?? null;
      const ownerPrincipalId =
        found?.ownerPrincipalId ?? ownerCheckRow?.ownerPrincipalId ?? req.principal?.id ?? null;
      const activeGrants = await PcAccessGrant.findAll({
        where: { containerName: canonicalName, revokedAt: null },
        attributes: ["principalId"],
      }).catch(() => []);
      const recipientPrincipalIds = activeGrants.map((g) => g.principalId);

      await Container.destroy({ where: { name: canonicalName } }).catch(() => {});
      await PcAccessGrant.destroy({ where: { containerName: canonicalName } }).catch(() => {});
      await PcInvite.destroy({ where: { containerName: canonicalName } }).catch(() => {});
      await SharedFolderMount.destroy({ where: { containerName: canonicalName } }).catch(() => {});
      await ResourceLease.destroy({ where: { containerName: canonicalName } }).catch(() => {});
      await PcSchedule.destroy({ where: { containerName: canonicalName } }).catch(() => {});
      const pendingInvites = await Notification.findAll({
        where: { containerName: canonicalName, type: "pc_invite", status: "pending" },
      }).catch(() => []);
      if (pendingInvites.length > 0) {
        const now = new Date();
        for (const n of pendingInvites) {
          await n.update({ status: "cancelled", respondedAt: now }).catch(() => {});
          broadcast("notification:updated", {
            id: n.id,
            recipientUid: n.recipientUid,
            recipientPrincipalId: n.recipientPrincipalId,
            status: "cancelled",
            respondedAt: now.toISOString(),
          });
        }
      }
      broadcast("container:deleted", {
        id: uuid,
        name: canonicalName,
        dockerId,
        uid: ownerUid,
        ownerPrincipalId,
        recipientPrincipalIds,
      });

      const volumeCandidates = new Set<string>(inspected.volumes);
      if (found?.snapshotVolume) volumeCandidates.add(found.snapshotVolume);
      volumeCandidates.add(snapshotVolumeNameFor(canonicalName));

      const deletedVolumes: string[] = [];
      if (deleteAll) {
        for (const vol of volumeCandidates) {
          const removed = await removeDockerVolume(vol).catch(() => false);
          if (removed) deletedVolumes.push(vol);
        }
        await deleteSnapshotMetadata([...volumeCandidates]).catch(() => {});
      }

      const baseMsg = containerRemoved
        ? `Container ${canonicalName} removed successfully.`
        : `Container ${identifier} was not found; nothing to remove.`;

      const volMsg = deleteAll
        ? deletedVolumes.length > 0
          ? ` Deleted attached volume(s): ${deletedVolumes.join(", ")}.`
          : " No attached volumes to delete."
        : " Snapshot volume retained (use --all to remove volumes).";

      res.json({
        success: true,
        message: baseMsg + volMsg,
        deletedVolumes,
        volumesRetained: !deleteAll,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

// --- Exec routes ---

/**
 * `POST /api/container/:identifier/bash`
 *
 * Executes a Bash command inside the container via `docker exec` under the caller's
 * granted OS user, logs the activity on completion, and returns buffered output.
 *
 * Auth: `authenticate`, `requirePermission("pc:exec")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ command: string }`.
 * Response: `200 { success: boolean, stdout: string, stderr: string, exitCode: number }`,
 * `400 { success: false, error: string }`, or `500 { success: false, error, stdout, stderr, exitCode: 1 }`.
 */
router.post(
  "/container/:identifier/bash",
  authenticate,
  requirePermission("pc:exec"),
  (req: Request, res: Response): void => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const { command } = req.body as { command?: string };

    if (!command) {
      res.status(400).json({ success: false, error: "Command is required." });
      return;
    }

    const agent = auditAgentFromReq(req);
    const execArgs = ["exec"];
    if (req.grantedOsUser && req.grantedOsUser !== "root") {
      execArgs.push("--user", req.grantedOsUser);
    }
    execArgs.push(identifier, "/bin/bash", "-c", command);
    const proc = spawn("docker", execArgs);
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (chunk: Buffer) => { stdout += chunk; });
    proc.stderr.on("data", (chunk: Buffer) => { stderr += chunk; });

    proc.on("close", (code) => {
      const exitCode = code ?? 0;
      const output = stdout + stderr;
      // Only log if docker exec actually ran inside the container
      if (!output.includes("No such container")) {
        logActivity(identifier, { activityType: "bash", agent, command, output, exitCode });
      }
      res.json({ success: exitCode === 0, stdout, stderr, exitCode });
    });

    proc.on("error", (err) => {
      // spawn-level error (docker binary missing/PATH issue) — not a container activity
      res.status(500).json({ success: false, error: err.message, stdout, stderr, exitCode: 1 });
    });
  },
);

/**
 * `POST /api/container/:identifier/streambash`
 *
 * Runs a Bash command inside the container via `docker exec` under the caller's
 * granted OS user and streams stdout/stderr chunks over Server-Sent Events
 * (`text/event-stream`), logging activity upon exit.
 *
 * Auth: `authenticate`, `requirePermission("pc:exec")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ command: string }`.
 * Response (SSE JSON frames):
 * - `{ type: "stdout" | "stderr", chunk: string }` — incremental output
 * - `{ type: "exit", code: number }` — command exit code
 * - `{ type: "error", message: string }` — spawn-level error
 */
router.post(
  "/container/:identifier/streambash",
  authenticate,
  requirePermission("pc:exec"),
  (req: Request, res: Response): void => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const { command } = req.body as { command?: string };
    const agent = auditAgentFromReq(req);

    if (!command) {
      res.status(400).json({ success: false, error: "command is required" });
      return;
    }
    if (!validateIdentifier(identifier, res)) return;

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();
    res.socket?.setNoDelay(true);

    const send = (obj: object): void => {
      res.write(`data: ${JSON.stringify(obj)}\n\n`);
    };

    const execArgs = ["exec"];
    if (req.grantedOsUser && req.grantedOsUser !== "root") {
      execArgs.push("--user", req.grantedOsUser);
    }
    execArgs.push(identifier, "/bin/bash", "-c", command);
    const proc = spawn("docker", execArgs);

    // Track whether Docker reported the container doesn't exist (streamed via stderr)
    let noContainerErr = false;

    proc.stdout.on("data", (chunk: Buffer) =>
      send({ type: "stdout", chunk: chunk.toString() }),
    );
    proc.stderr.on("data", (chunk: Buffer) => {
      const s = chunk.toString();
      if (s.includes("No such container")) noContainerErr = true;
      send({ type: "stderr", chunk: s });
    });
    proc.on("close", (code) => {
      if (!noContainerErr) {
        logActivity(identifier, { activityType: "bash", agent, command, exitCode: code ?? 0 });
      }
      send({ type: "exit", code: code ?? 0 });
      res.end();
    });
    proc.on("error", (err) => {
      // spawn-level error — not a container activity
      send({ type: "error", message: err.message });
      res.end();
    });

    // Kill the process when the client disconnects
    res.on("close", () => {
      if (!res.writableEnded) proc.kill();
    });
  },
);

/**
 * `POST /api/container/:identifier/exec`
 *
 * Executes a Node.js snippet (`node -e`) inside the container via `docker exec`
 * under the caller's granted OS user and records the execution in activity history.
 *
 * Auth: `authenticate`, `requirePermission("pc:exec")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ code: string }`.
 * Response: `200 { success: boolean, stdout: string, stderr: string, exitCode: number }`,
 * `400 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.post(
  "/container/:identifier/exec",
  authenticate,
  requirePermission("pc:exec"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const { code } = req.body as { code?: string };

    if (!code) {
      res.status(400).json({ success: false, error: "Code is required." });
      return;
    }

    const agent = auditAgentFromReq(req);
    const args = ["exec"];
    if (req.grantedOsUser && req.grantedOsUser !== "root") {
      args.push("--user", req.grantedOsUser);
    }
    args.push(identifier, "node", "-e", code);

    try {
      const { stdout, stderr, exitCode } = await spawnDocker(args);
      if (!stderr.includes("No such container")) {
        logActivity(identifier, {
          activityType: "exec",
          agent,
          command: code,
          output: stdout + stderr,
          exitCode,
        });
      }
      res.json({ success: exitCode === 0, stdout, stderr, exitCode });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

export default router;
