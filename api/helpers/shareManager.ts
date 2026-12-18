/**
 * Shared folder manager — creates persistent Docker volumes (`a2compute_share_<name>`)
 * and attaches/detaches them across one or more PCs (`/mnt/shared/<name>`),
 * preserving existing container state, ports, and private snapshot volumes.
 */

import path from "path";
import {
  AUDIO_CONTAINER_PORT,
  SHARED_MOUNT_ROOT,
  SHARE_VOLUME_PREFIX,
  SLUG_REGEX,
  SNAPSHOT_MOUNT_PATH,
  VNC_CONTAINER_PORT,
} from "../config";
import {
  Container,
  SharedFolder,
  SharedFolderMount,
} from "../db/models";
import {
  execFilePromise,
  removeDockerVolume,
  snapshotVolumeNameFor,
  spawnDocker,
} from "./docker";
import { resolveCanonicalContainerName, resolvePcOwnerUid } from "./iamService";
import { broadcast } from "../ws/broadcast";

/**
 * Creates an `Error` annotated with an HTTP status code for shared-folder operations.
 *
 * @param message - Human-readable error message.
 * @param status - HTTP status code (e.g., `400`, `404`, `409`).
 * @returns An `Error` instance with a `status` property attached.
 */
function httpError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

/**
 * Builds the canonical Docker named volume name for a shared folder slug.
 *
 * @param shareName - Shared folder slug name (e.g., `"team-data"`).
 * @returns Docker volume name prefixed with {@link SHARE_VOLUME_PREFIX}.
 *
 * @example
 * ```ts
 * const vol = shareVolumeNameFor("team-data"); // "a2compute_share_team-data"
 * ```
 */
export function shareVolumeNameFor(shareName: string): string {
  return `${SHARE_VOLUME_PREFIX}${shareName}`;
}

/**
 * Builds the default POSIX container mount path for a shared folder slug.
 *
 * @param shareName - Shared folder slug name.
 * @returns Absolute POSIX mount path under {@link SHARED_MOUNT_ROOT}.
 *
 * @example
 * ```ts
 * const mountPath = shareMountPathFor("team-data"); // "/mnt/shared/team-data"
 * ```
 */
export function shareMountPathFor(shareName: string): string {
  return path.posix.join(SHARED_MOUNT_ROOT, shareName);
}

/**
 * Creates a new persistent Docker-backed shared folder volume, persists its {@link SharedFolder}
 * record, and broadcasts a `share:created` event.
 *
 * @param options - Creation parameters including slug `name`, optional `workspaceId`, `createdBy`, `ownerPrincipalId`, and `uid`.
 * @returns A promise resolving to the newly created {@link SharedFolder} model instance.
 *
 * @example
 * ```ts
 * const share = await createSharedFolder({ name: "datasets", uid: 1, createdBy: "alice" });
 * ```
 */
export async function createSharedFolder(options: {
  name: string;
  workspaceId?: string | null;
  createdBy?: string | null;
  ownerPrincipalId?: string | null;
  uid?: number | null;
}): Promise<SharedFolder> {
  const cleanName = (options.name ?? "").trim();
  if (!cleanName || !SLUG_REGEX.test(cleanName)) {
    throw httpError(
      "Share name must be 1-48 chars: alphanumeric, underscore, or hyphen.",
      400,
    );
  }

  const existing = await SharedFolder.findOne({ where: { name: cleanName } });
  if (existing) {
    throw httpError(`Shared folder "${cleanName}" already exists.`, 409);
  }

  const volumeName = shareVolumeNameFor(cleanName);
  await execFilePromise("docker", ["volume", "create", volumeName]);

  const share = await SharedFolder.create({
    name: cleanName,
    volumeName,
    workspaceId: options.workspaceId ?? null,
    createdBy: options.createdBy ?? null,
    ownerPrincipalId: options.ownerPrincipalId ?? null,
    uid: options.uid ?? null,
  });

  broadcast("share:created", share.toJSON());
  return share;
}

/**
 * Lists all shared folders ordered by creation time along with their active container mounts.
 *
 * @returns A promise resolving to an array of serialized shared folder descriptors including nested `mounts`.
 *
 * @example
 * ```ts
 * const folders = await listSharedFolders();
 * ```
 */
export async function listSharedFolders(): Promise<
  Array<{
    id: string;
    name: string;
    volumeName: string;
    workspaceId: string | null;
    createdBy: string | null;
    ownerPrincipalId: string | null;
    uid: number | null;
    createdAt: string;
    mounts: Array<{
      containerName: string;
      mountPath: string;
      mode: "rw" | "ro";
    }>;
  }>
> {
  const shares = await SharedFolder.findAll({ order: [["createdAt", "ASC"]] });
  const mounts = await SharedFolderMount.findAll();

  return shares.map((s) => ({
    id: s.id,
    name: s.name,
    volumeName: s.volumeName,
    workspaceId: s.workspaceId,
    createdBy: s.createdBy,
    ownerPrincipalId: s.ownerPrincipalId,
    uid: s.uid,
    createdAt: s.createdAt.toISOString(),
    mounts: mounts
      .filter((m) => m.shareId === s.id)
      .map((m) => ({
        containerName: m.containerName,
        mountPath: m.mountPath,
        mode: m.mode,
      })),
  }));
}

/**
 * Recreates an existing Docker container with its current {@link SharedFolderMount} bindings
 * while preserving rootfs changes via an ephemeral `docker commit`, port bindings, password,
 * hostname, running state, and private snapshot volume.
 *
 * @param containerName - Canonical name of the container to recreate.
 * @returns A promise that resolves once the container is recreated and temporary images are cleaned up.
 */
async function recreateContainerWithCurrentMounts(
  containerName: string,
): Promise<void> {
  const rawInspect = await execFilePromise("docker", ["inspect", containerName]);
  const parsed = JSON.parse(rawInspect) as Array<{
    State?: { Status?: string };
    Config?: {
      Image?: string;
      Env?: string[];
      Cmd?: string[] | null;
    };
    HostConfig?: {
      PortBindings?: Record<string, Array<{ HostPort?: string }> | undefined>;
    };
    Mounts?: Array<{
      Type?: string;
      Name?: string;
      Destination?: string;
      RW?: boolean;
    }>;
  }>;

  const info = parsed[0];
  if (!info) throw httpError(`Container "${containerName}" not found.`, 404);

  const wasRunning = info.State?.Status === "running";
  const dbRow = await Container.findOne({ where: { name: containerName } });

  const mounts = await SharedFolderMount.findAll({ where: { containerName } });
  const shareIds = mounts.map((m) => m.shareId);
  const shares = shareIds.length
    ? await SharedFolder.findAll({ where: { id: shareIds } })
    : [];
  const shareMap = new Map(shares.map((s) => [s.id, s]));

  // Preserve current rootfs changes via ephemeral commit
  const tempImage = `a2c-reattach-${containerName.toLowerCase()}:${Date.now()}`;
  await execFilePromise("docker", ["commit", containerName, tempImage]);

  try {
    const snapVol =
      dbRow?.snapshotVolume ||
      info.Mounts?.find((m) => m.Destination === SNAPSHOT_MOUNT_PATH)?.Name ||
      snapshotVolumeNameFor(containerName);

    await execFilePromise("docker", ["volume", "create", snapVol]);

    const args: string[] = ["run", "-d", "--name", containerName, "--hostname", containerName];
    if (dbRow?.type !== "terminal") {
      args.push("--shm-size=256m");
    }

    // Re-apply VNC_RESOLUTION or similar env
    const resEnv = info.Config?.Env?.find((e) => e.startsWith("VNC_RESOLUTION="));
    if (resEnv) args.push("-e", resEnv);

    // Re-apply port bindings
    const bindings = info.HostConfig?.PortBindings ?? {};
    const vncHost = bindings[`${VNC_CONTAINER_PORT}/tcp`]?.[0]?.HostPort ?? (dbRow?.port ? String(dbRow.port) : null);
    const termHost = bindings["7080/tcp"]?.[0]?.HostPort ?? (dbRow?.termPort ? String(dbRow.termPort) : null);
    const audioHost = bindings[`${AUDIO_CONTAINER_PORT}/tcp`]?.[0]?.HostPort ?? (dbRow?.audioPort ? String(dbRow.audioPort) : null);

    if (vncHost) args.push("-p", `${vncHost}:${VNC_CONTAINER_PORT}`);
    if (termHost) args.push("-p", `${termHost}:7080`);
    if (audioHost) args.push("-p", `${audioHost}:${AUDIO_CONTAINER_PORT}`);

    // Re-attach private snapshot volume
    args.push("-v", `${snapVol}:${SNAPSHOT_MOUNT_PATH}`);

    // Attach all configured shared folders
    for (const m of mounts) {
      const s = shareMap.get(m.shareId);
      if (!s) continue;
      args.push("-v", `${s.volumeName}:${m.mountPath}:${m.mode}`);
    }

    args.push(tempImage);

    // Pass original desktop password arg if present
    if (dbRow?.type !== "terminal" && dbRow?.password) {
      args.push("--passwd", dbRow.password);
    } else if (Array.isArray(info.Config?.Cmd) && info.Config!.Cmd!.length > 0) {
      args.push(...info.Config!.Cmd!);
    }

    await execFilePromise("docker", ["rm", "-f", containerName]);
    const newId = await execFilePromise("docker", args);

    if (dbRow) {
      await dbRow.update({ dockerId: newId });
    }

    if (!wasRunning) {
      await execFilePromise("docker", ["stop", containerName]).catch(() => {});
    } else {
      // Ensure shared directories are group-writable for non-root agent collaboration
      for (const m of mounts) {
        if (m.mode === "rw") {
          await spawnDocker([
            "exec",
            containerName,
            "bash",
            "-c",
            `groupadd -g 2900 -f a2cshared && chown root:a2cshared "${m.mountPath}" && chmod 2775 "${m.mountPath}"`,
          ]).catch(() => {});
        }
      }
    }
  } finally {
    await execFilePromise("docker", ["rmi", "-f", tempImage]).catch(() => {});
  }
}

/**
 * Attaches a shared folder (by slug name or UUID) to a target container, recreating the container
 * to apply the Docker volume mount and broadcasting `share:updated`.
 *
 * @param options - Attachment options specifying `shareIdentifier`, `containerIdentifier`, optional `mode` (`"rw"` or `"ro"`), and optional `mountPath`.
 * @returns A promise resolving to `{ shareName, containerName, mountPath, mode }`.
 *
 * @example
 * ```ts
 * const mount = await attachShareToContainer({
 *   shareIdentifier: "datasets",
 *   containerIdentifier: "dev-pc",
 *   mode: "rw",
 * });
 * ```
 */
export async function attachShareToContainer(options: {
  shareIdentifier: string;
  containerIdentifier: string;
  mode?: "rw" | "ro";
  mountPath?: string;
}): Promise<{
  shareName: string;
  containerName: string;
  mountPath: string;
  mode: "rw" | "ro";
}> {
  const share = await SharedFolder.findOne({
    where: SLUG_REGEX.test(options.shareIdentifier)
      ? { name: options.shareIdentifier }
      : { id: options.shareIdentifier },
  });
  if (!share) {
    const byId = await SharedFolder.findByPk(options.shareIdentifier);
    if (!byId) throw httpError(`Shared folder "${options.shareIdentifier}" not found.`, 404);
    return attachResolved(byId, options);
  }
  return attachResolved(share, options);
}

/**
 * Upserts the {@link SharedFolderMount} database binding for an already-resolved {@link SharedFolder},
 * recreates the target container with the updated mounts, and emits `share:updated`.
 *
 * @param share - Resolved {@link SharedFolder} model instance.
 * @param options - Container identifier, mount access mode, and optional custom mount path.
 * @returns A promise resolving to `{ shareName, containerName, mountPath, mode }`.
 */
async function attachResolved(
  share: SharedFolder,
  options: {
    containerIdentifier: string;
    mode?: "rw" | "ro";
    mountPath?: string;
  },
): Promise<{
  shareName: string;
  containerName: string;
  mountPath: string;
  mode: "rw" | "ro";
}> {
  const containerName = await resolveCanonicalContainerName(options.containerIdentifier);
  const mode: "rw" | "ro" = options.mode === "ro" ? "ro" : "rw";
  const mountPath = options.mountPath?.trim() || shareMountPathFor(share.name);
  if (!mountPath.startsWith("/")) {
    throw httpError("mountPath must be an absolute path inside the container.", 400);
  }

  const pcOwnerUid = await resolvePcOwnerUid(containerName, share.uid);
  const existing = await SharedFolderMount.findOne({
    where: { shareId: share.id, containerName },
  });
  if (existing) {
    await existing.update({
      mountPath,
      mode,
      ...(pcOwnerUid && !existing.uid ? { uid: pcOwnerUid } : {}),
    });
  } else {
    await SharedFolderMount.create({
      shareId: share.id,
      containerName,
      mountPath,
      mode,
      uid: pcOwnerUid,
    });
  }

  await recreateContainerWithCurrentMounts(containerName);
  broadcast("share:updated", {
    shareId: share.id,
    containerName,
    uid: share.uid ?? null,
    ownerPrincipalId: share.ownerPrincipalId ?? null,
  });

  return { shareName: share.name, containerName, mountPath, mode };
}

/**
 * Detaches a shared folder from a container, recreates the container without the mount,
 * and broadcasts a `share:updated` event.
 *
 * @param shareIdentifier - Shared folder slug name or UUID.
 * @param containerIdentifier - Target container name, UUID, or short Docker ID.
 * @returns A promise resolving to `{ shareName, containerName }`.
 *
 * @example
 * ```ts
 * await detachShareFromContainer("datasets", "dev-pc");
 * ```
 */
export async function detachShareFromContainer(
  shareIdentifier: string,
  containerIdentifier: string,
): Promise<{ shareName: string; containerName: string }> {
  const share =
    (await SharedFolder.findOne({ where: { name: shareIdentifier } })) ??
    (await SharedFolder.findByPk(shareIdentifier));
  if (!share) throw httpError(`Shared folder "${shareIdentifier}" not found.`, 404);

  const containerName = await resolveCanonicalContainerName(containerIdentifier);
  await SharedFolderMount.destroy({
    where: { shareId: share.id, containerName },
  });

  await recreateContainerWithCurrentMounts(containerName).catch(() => {});
  broadcast("share:updated", {
    shareId: share.id,
    containerName,
    uid: share.uid ?? null,
    ownerPrincipalId: share.ownerPrincipalId ?? null,
  });

  return { shareName: share.name, containerName };
}

/**
 * Permanently deletes a shared folder: unmounts it from all attached containers, removes its
 * backing Docker volume, destroys its database record, and broadcasts `share:deleted`.
 *
 * @param shareIdentifier - Shared folder slug name or UUID to delete.
 * @returns A promise that resolves once the share, its mounts, and its Docker volume are removed.
 *
 * @example
 * ```ts
 * await deleteSharedFolder("datasets");
 * ```
 */
export async function deleteSharedFolder(shareIdentifier: string): Promise<void> {
  const share =
    (await SharedFolder.findOne({ where: { name: shareIdentifier } })) ??
    (await SharedFolder.findByPk(shareIdentifier));
  if (!share) throw httpError(`Shared folder "${shareIdentifier}" not found.`, 404);

  const mounts = await SharedFolderMount.findAll({ where: { shareId: share.id } });
  await SharedFolderMount.destroy({ where: { shareId: share.id } });

  for (const m of mounts) {
    await recreateContainerWithCurrentMounts(m.containerName).catch(() => {});
  }

  await removeDockerVolume(share.volumeName).catch(() => {});
  await share.destroy();
  broadcast("share:deleted", {
    id: share.id,
    name: share.name,
    uid: share.uid ?? null,
    ownerPrincipalId: share.ownerPrincipalId ?? null,
  });
}
