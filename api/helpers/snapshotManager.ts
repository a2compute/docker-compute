/**
 * Snapshot lifecycle manager using restic + pre-boot container restore hook.
 *
 * Security & isolation design:
 *  - Each PC mounts only its own dedicated volume (`a2compute_<PC_NAME>`).
 *  - Each repository is encrypted with a unique 256-bit random password stored
 *    strictly on the host in SQLite (`SnapshotRepo`), never in container env
 *    vars or Docker images.
 *  - Every `docker exec` invocation pipes the repository password over stdin
 *    (`--password-file /dev/stdin`), keeping it invisible in `ps` and `/proc`.
 *  - All Docker CLI calls use explicit argument arrays (`execFile` / `spawn`)
 *    and validated identifiers to prevent shell command injection.
 */

import crypto from "crypto";
import {
  SNAPSHOT_MOUNT_PATH,
  SNAPSHOT_ID_REGEX,
  MAX_SNAPSHOTS_PER_PC,
} from "../config";
import {
  execFilePromise,
  spawnDocker,
  resumeContainer,
  snapshotVolumeNameFor,
} from "./docker";
import {
  FILES_CONFIGS_PATHS,
  FILES_CONFIGS_EXCLUDES,
  FULL_SYSTEM_EXCLUDES,
  withSnapshotLock,
  httpError,
  sanitizeTitle,
  tagSafeTitle,
  formatDateTag,
  formatDateTimeTag,
  parseTagValue,
  inferScope,
  inspectContainerTarget,
  execRestic,
  repoConfigExists,
  ensureRepoInitialized,
  fetchResticSnapshots,
  computeDiffCount,
  type ContainerTarget,
  type ResticSnapshotRaw,
} from "./resticClient";
import { Snapshot, SnapshotRepo } from "../db/models";
import { resolvePcOwnerUid } from "./iamService";
import { broadcast } from "../ws/broadcast";
import type { SnapshotInfo, SnapshotKind, SnapshotScope } from "../types";

// --- Constants ---

const RESTORE_TIMEOUT_MS = 600_000;
const RESTORE_POLL_MS = 1_000;

// --- Repository lookup ---

/**
 * Looks up or creates the host-side {@link SnapshotRepo} record containing a 256-bit random
 * restic repository password for a container's persistent snapshot volume.
 *
 * @param volumeName - Docker snapshot volume name (`a2compute_<PC_NAME>`).
 * @param containerName - Canonical container name associated with the volume.
 * @returns A promise resolving to the existing or newly created {@link SnapshotRepo} instance.
 */
async function getOrCreateRepo(
  volumeName: string,
  containerName: string,
): Promise<SnapshotRepo> {
  const ownerUid = await resolvePcOwnerUid(containerName);
  const existing = await SnapshotRepo.findOne({ where: { volumeName } });
  if (existing) {
    const patch: Partial<{ containerName: string; uid: number | null }> = {};
    if (existing.containerName !== containerName) patch.containerName = containerName;
    if (!existing.uid && ownerUid) patch.uid = ownerUid;
    if (Object.keys(patch).length > 0) await existing.update(patch);
    return existing;
  }

  const repoPassword = crypto.randomBytes(32).toString("hex");
  return SnapshotRepo.create({
    volumeName,
    containerName,
    repoPassword,
    uid: ownerUid,
  });
}

/**
 * Enforces the {@link MAX_SNAPSHOTS_PER_PC} cap by pruning the oldest restic snapshot(s) via
 * `restic forget --prune` and deleting their cached {@link Snapshot} rows before adding a new one.
 *
 * @param containerName - Canonical name of the running container.
 * @param volumeName - Backing Docker snapshot volume name.
 * @param repoPassword - Host-side restic repository password.
 * @param sortedSnaps - Chronologically sorted (oldest-first) array of existing restic snapshots.
 * @returns A promise resolving to the remaining snapshots after any pruning.
 */
async function truncateOldestSnapshotsIfFull(
  containerName: string,
  volumeName: string,
  repoPassword: string,
  sortedSnaps: ResticSnapshotRaw[],
): Promise<ResticSnapshotRaw[]> {
  if (sortedSnaps.length < MAX_SNAPSHOTS_PER_PC) return sortedSnaps;

  const removeCount = sortedSnaps.length - (MAX_SNAPSHOTS_PER_PC - 1);
  const toRemove = sortedSnaps.slice(0, removeCount);
  const remaining = sortedSnaps.slice(removeCount);

  const forgetRes = await execRestic(containerName, repoPassword, [
    "forget",
    "--prune",
    "--quiet",
    ...toRemove.map((s) => s.id),
  ]);
  if (forgetRes.exitCode !== 0) {
    throw httpError(
      `Failed to prune oldest snapshot(s): ${forgetRes.stderr || forgetRes.stdout}`,
      500,
    );
  }

  await Snapshot.destroy({
    where: {
      volumeName,
      snapshotId: toRemove.map((s) => s.short_id),
    },
  });

  console.log(
    `[snapshots] Truncated ${toRemove.length} oldest snapshot(s) for "${containerName}" (cap: ${MAX_SNAPSHOTS_PER_PC})`,
  );
  return remaining;
}

/**
 * Executes an internal restic backup inside a container already guarded by {@link withSnapshotLock},
 * computes diff counts against the previous snapshot, persists metadata in SQLite, and broadcasts `snapshot:created`.
 *
 * @param containerName - Canonical name of the running target container.
 * @param volumeName - Backing Docker snapshot volume name.
 * @param repo - Persisted {@link SnapshotRepo} containing encryption credentials.
 * @param options - Snapshot creation options specifying optional `title`, `kind`, and `fullSystem` flag.
 * @returns A promise resolving to the created {@link SnapshotInfo}.
 */
async function createSnapshotInternal(
  containerName: string,
  volumeName: string,
  repo: SnapshotRepo,
  options: { title?: string; kind: SnapshotKind; fullSystem?: boolean },
): Promise<SnapshotInfo> {
  await ensureRepoInitialized(containerName, repo);

  const rawExisting = await fetchResticSnapshots(containerName, repo.repoPassword);
  const remainingSnaps = await truncateOldestSnapshotsIfFull(
    containerName,
    volumeName,
    repo.repoPassword,
    rawExisting,
  );
  const prevSnap = remainingSnaps[remainingSnaps.length - 1] ?? null;

  const scope: SnapshotScope = options.fullSystem ? "full-system" : "files-configs";
  const targetPaths = options.fullSystem ? ["/"] : FILES_CONFIGS_PATHS;
  const targetExcludes = options.fullSystem
    ? FULL_SYSTEM_EXCLUDES
    : FILES_CONFIGS_EXCLUDES;

  const now = new Date();
  const defaultTitle =
    options.kind === "initial"
      ? "initial"
      : options.kind === "daily"
        ? `daily-${formatDateTag(now)}`
        : `manual-${formatDateTimeTag(now)}`;

  const title = sanitizeTitle(options.title, defaultTitle);

  const excludeArgs = targetExcludes.flatMap((p) => ["--exclude", p]);
  const backupArgs = [
    "backup",
    ...targetPaths,
    "--one-file-system",
    "--json",
    "--tag",
    `title:${tagSafeTitle(title)}`,
    "--tag",
    `kind:${options.kind}`,
    "--tag",
    `scope:${scope}`,
    ...excludeArgs,
  ];

  const backupRes = await execRestic(containerName, repo.repoPassword, backupArgs);

  // Parse the summary NDJSON line for the new snapshot ID
  let fullId = "";
  for (const line of backupRes.stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const msg = JSON.parse(trimmed) as {
        message_type?: string;
        snapshot_id?: string;
      };
      if (msg.message_type === "summary" && msg.snapshot_id) {
        fullId = msg.snapshot_id;
      }
    } catch {
      // skip non-JSON lines
    }
  }

  // Exit 3 in restic means some volatile files vanished during scan; acceptable if snapshot was written
  if ((backupRes.exitCode !== 0 && backupRes.exitCode !== 3) || !fullId) {
    throw httpError(
      `Snapshot backup failed: ${backupRes.stderr || backupRes.stdout || `exit code ${backupRes.exitCode}`}`,
      500,
    );
  }

  const shortId = fullId.slice(0, 8);
  const changesCount = prevSnap
    ? await computeDiffCount(containerName, repo.repoPassword, prevSnap.id, fullId)
    : null;

  const afterSnaps = await fetchResticSnapshots(containerName, repo.repoPassword);
  const createdRaw = afterSnaps.find((s) => s.id === fullId || s.short_id === shortId);
  const snapshotTime = createdRaw?.time ? new Date(createdRaw.time) : now;

  await Snapshot.upsert({
    volumeName,
    containerName,
    snapshotId: shortId,
    fullId,
    title,
    kind: options.kind,
    scope,
    changesCount,
    snapshotTime,
    uid: repo.uid ?? (await resolvePcOwnerUid(containerName)),
  });

  if (options.kind === "daily" || options.kind === "initial") {
    await repo.update({ lastAutoSnapshotAt: snapshotTime });
  }

  const result: SnapshotInfo = {
    id: shortId,
    fullId,
    title,
    kind: options.kind,
    scope,
    changes: changesCount,
    createdAt: snapshotTime.toISOString(),
  };

  broadcast("snapshot:created", { containerName, snapshot: result });
  return result;
}

// --- Public API ---

/**
 * Pre-provisions or retrieves the host-side {@link SnapshotRepo} encryption key record for a
 * newly created container, reusing any existing record if the volume was retained.
 *
 * @param containerName - Canonical container name.
 * @param volumeName - Optional explicit Docker volume name; defaults to {@link snapshotVolumeNameFor}.
 * @returns A promise resolving to the container's {@link SnapshotRepo} record.
 *
 * @example
 * ```ts
 * await registerSnapshotRepoForContainer("dev-pc");
 * ```
 */
export async function registerSnapshotRepoForContainer(
  containerName: string,
  volumeName?: string,
): Promise<SnapshotRepo> {
  const resolvedVolume = volumeName || snapshotVolumeNameFor(containerName);
  return getOrCreateRepo(resolvedVolume, containerName);
}

/**
 * Schedules a non-blocking initial baseline snapshot 4 seconds after a container boots, skipping
 * creation if the volume already holds snapshots from a previous container lifecycle.
 *
 * @param containerName - Canonical name of the newly started container.
 * @returns Nothing.
 *
 * @example
 * ```ts
 * scheduleInitialSnapshot("dev-pc");
 * ```
 */
export function scheduleInitialSnapshot(containerName: string): void {
  setTimeout(async () => {
    try {
      await withSnapshotLock(containerName, async () => {
        const target = await inspectContainerTarget(containerName);
        if (target.status !== "running") return;

        const repo = await getOrCreateRepo(target.volumeName, target.name);
        await ensureRepoInitialized(target.name, repo);
        const existing = await fetchResticSnapshots(target.name, repo.repoPassword);
        if (existing.length > 0) {
          // Ensure repo schedule timestamp is set if volume already had snapshots
          if (!repo.lastAutoSnapshotAt) {
            await repo.update({ lastAutoSnapshotAt: new Date() });
          }
          return;
        }

        await createSnapshotInternal(target.name, target.volumeName, repo, {
          title: "initial",
          kind: "initial",
        });
        console.log(`[snapshots] Initial baseline snapshot created for "${target.name}"`);
      });
    } catch (err) {
      console.warn(
        `[snapshots] Initial snapshot skipped for "${containerName}": ${(err as Error).message}`,
      );
    }
  }, 4_000);
}

/**
 * Creates a manual or scheduled restic snapshot of a running container's filesystem under a
 * per-container lock. Throws HTTP 409 if the container is not running.
 *
 * @param identifier - Container name or short Docker ID to snapshot.
 * @param options - Optional snapshot metadata (`title`, `kind`, and `fullSystem` scope toggle).
 * @returns A promise resolving to the newly created {@link SnapshotInfo}.
 *
 * @example
 * ```ts
 * const snap = await createSnapshot("dev-pc", { title: "before-migration", fullSystem: false });
 * ```
 */
export async function createSnapshot(
  identifier: string,
  options: { title?: string; kind?: SnapshotKind; fullSystem?: boolean } = {},
): Promise<SnapshotInfo> {
  const target = await inspectContainerTarget(identifier);

  return withSnapshotLock(target.name, async () => {
    if (target.status !== "running") {
      throw httpError(
        `Container "${target.name}" is ${target.status}. Start it before taking a snapshot.`,
        409,
      );
    }
    const repo = await getOrCreateRepo(target.volumeName, target.name);
    return createSnapshotInternal(target.name, target.volumeName, repo, {
      title: options.title,
      kind: options.kind ?? "manual",
      fullSystem: options.fullSystem,
    });
  });
}

/**
 * Lists all snapshots for a container in ascending chronological order. Queries live restic
 * metadata and syncs missing SQLite cache rows when running, or falls back to cached DB rows
 * when the container is stopped or deleted with a retained volume.
 *
 * @param identifier - Container name or short Docker ID whose snapshots should be listed.
 * @returns A promise resolving to `{ containerName, volumeName, snapshots }`.
 *
 * @example
 * ```ts
 * const { snapshots } = await listSnapshots("dev-pc");
 * ```
 */
export async function listSnapshots(identifier: string): Promise<{
  containerName: string;
  volumeName: string;
  snapshots: SnapshotInfo[];
}> {
  let target: ContainerTarget;
  try {
    target = await inspectContainerTarget(identifier);
  } catch (err) {
    // Allow listing cached snapshots for an already-deleted container whose volume was retained
    if ((err as { status?: number }).status === 404) {
      const volumeName = snapshotVolumeNameFor(identifier);
      const cached = await Snapshot.findAll({
        where: { volumeName },
        order: [["snapshotTime", "ASC"]],
      });
      if (cached.length > 0) {
        return {
          containerName: identifier,
          volumeName,
          snapshots: cached.map((s) => ({
            id: s.snapshotId,
            fullId: s.fullId,
            title: s.title,
            kind: s.kind,
            scope: (s.scope as SnapshotScope) || "files-configs",
            changes: s.changesCount,
            createdAt: s.snapshotTime.toISOString(),
          })),
        };
      }
    }
    throw err;
  }

  return withSnapshotLock(target.name, async () => {
    const repo = await SnapshotRepo.findOne({ where: { volumeName: target.volumeName } });

    if (target.status !== "running" || !repo) {
      const cached = await Snapshot.findAll({
        where: { volumeName: target.volumeName },
        order: [["snapshotTime", "ASC"]],
      });
      return {
        containerName: target.name,
        volumeName: target.volumeName,
        snapshots: cached.map((s) => ({
          id: s.snapshotId,
          fullId: s.fullId,
          title: s.title,
          kind: s.kind,
          scope: (s.scope as SnapshotScope) || "files-configs",
          changes: s.changesCount,
          createdAt: s.snapshotTime.toISOString(),
        })),
      };
    }

    const hasConfig = await repoConfigExists(target.name);
    if (!hasConfig) {
      return { containerName: target.name, volumeName: target.volumeName, snapshots: [] };
    }

    await ensureRepoInitialized(target.name, repo);
    const rawList = await fetchResticSnapshots(target.name, repo.repoPassword);
    const dbRows = await Snapshot.findAll({
      where: { volumeName: target.volumeName },
    });
    const dbByShortId = new Map(dbRows.map((r) => [r.snapshotId, r]));

    const snapshots: SnapshotInfo[] = [];
    for (let i = 0; i < rawList.length; i++) {
      const raw = rawList[i];
      const existing = dbByShortId.get(raw.short_id);
      const tagTitle = parseTagValue(raw.tags, "title:");
      const tagKind = parseTagValue(raw.tags, "kind:") as SnapshotKind | null;

      let changes = existing?.changesCount ?? null;
      if (!existing && i > 0) {
        changes = await computeDiffCount(
          target.name,
          repo.repoPassword,
          rawList[i - 1].id,
          raw.id,
        );
      }

      const title = existing?.title ?? tagTitle ?? "snapshot";
      const kind: SnapshotKind =
        existing?.kind ??
        (tagKind && ["initial", "manual", "daily", "pre-restore"].includes(tagKind)
          ? tagKind
          : "manual");
      const scope = inferScope(raw, existing?.scope as SnapshotScope | undefined);
      const snapshotTime = new Date(raw.time);

      if (!existing) {
        await Snapshot.upsert({
          volumeName: target.volumeName,
          containerName: target.name,
          snapshotId: raw.short_id,
          fullId: raw.id,
          title,
          kind,
          scope,
          changesCount: changes,
          snapshotTime,
          uid: repo.uid ?? (await resolvePcOwnerUid(target.name)),
        });
      }

      snapshots.push({
        id: raw.short_id,
        fullId: raw.id,
        title,
        kind,
        scope,
        changes,
        createdAt: snapshotTime.toISOString(),
      });
    }

    return { containerName: target.name, volumeName: target.volumeName, snapshots };
  });
}

/**
 * Restores a PC container to a previous snapshot ID using the pre-boot `/snapshot_hook.sh` hook:
 * verifies snapshot ownership, captures an automatic pre-restore safety snapshot, stages a
 * one-time restore key and marker on the volume, restarts the container, and waits for completion.
 *
 * @param identifier - Container name or short Docker ID to restore.
 * @param snapshotId - Hexadecimal restic snapshot ID (6-64 chars, short ID or full hash).
 * @returns A promise resolving to `{ containerName, restoredSnapshotId, preRestoreSnapshot }`.
 *
 * @example
 * ```ts
 * const result = await restoreSnapshot("dev-pc", "a1b2c3d4");
 * ```
 */
export async function restoreSnapshot(
  identifier: string,
  snapshotId: string,
): Promise<{
  containerName: string;
  restoredSnapshotId: string;
  preRestoreSnapshot: SnapshotInfo;
}> {
  if (!snapshotId || !SNAPSHOT_ID_REGEX.test(snapshotId)) {
    throw httpError(
      "Invalid snapshot ID. Must be a 6-64 character hexadecimal restic snapshot ID.",
      400,
    );
  }

  const target = await inspectContainerTarget(identifier);

  return withSnapshotLock(target.name, async () => {
    if (target.status !== "running") {
      await resumeContainer(target.name);
      // Give the entrypoint a brief moment to start before docker exec
      await new Promise((r) => setTimeout(r, 1_500));
    }

    const repo = await getOrCreateRepo(target.volumeName, target.name);
    await ensureRepoInitialized(target.name, repo);

    // Verify snapshot belongs to this container's repository BEFORE taking pre-restore snapshot
    const allSnaps = await fetchResticSnapshots(target.name, repo.repoPassword);
    const matches = allSnaps.filter(
      (s) =>
        s.short_id.toLowerCase() === snapshotId.toLowerCase() ||
        s.id.toLowerCase() === snapshotId.toLowerCase() ||
        s.id.toLowerCase().startsWith(snapshotId.toLowerCase()),
    );

    if (matches.length === 0) {
      throw httpError(
        `Snapshot "${snapshotId}" not found for container "${target.name}".`,
        404,
      );
    }
    if (matches.length > 1) {
      throw httpError(
        `Snapshot prefix "${snapshotId}" is ambiguous (${matches.length} matches). Provide the full snapshot ID.`,
        400,
      );
    }

    const chosen = matches[0];
    const dbMatch = await Snapshot.findOne({
      where: { volumeName: target.volumeName, snapshotId: chosen.short_id },
    });
    const targetScope = inferScope(chosen, dbMatch?.scope as SnapshotScope | undefined);
    const isFullSystem = targetScope === "full-system";

    // Verify the pre-boot hook exists inside the container before restarting
    const hookCheck = await spawnDocker([
      "exec",
      target.name,
      "test",
      "-x",
      "/snapshot_hook.sh",
    ]);
    if (hookCheck.exitCode !== 0) {
      throw httpError(
        `Pre-boot restore hook (/snapshot_hook.sh) is missing in "${target.name}". Rebuild Docker images with scripts/build-docker-images.sh.`,
        500,
      );
    }

    // 1. Automatically snapshot the current state before rolling back (matching scope)
    const preRestoreSnapshot = await createSnapshotInternal(
      target.name,
      target.volumeName,
      repo,
      {
        title: `pre-restore-${chosen.short_id}`,
        kind: "pre-restore",
        fullSystem: isFullSystem,
      },
    );

    // 2. Stage pending restore marker + one-time key over stdin (no CLI arg secrets)
    await spawnDocker([
      "exec",
      target.name,
      "rm",
      "-f",
      `${SNAPSHOT_MOUNT_PATH}/.restore_status`,
    ]);

    const writeKey = await spawnDocker(
      [
        "exec",
        "-i",
        target.name,
        "sh",
        "-c",
        `umask 077 && cat > ${SNAPSHOT_MOUNT_PATH}/.restore_key`,
      ],
      `${repo.repoPassword}\n`,
    );
    if (writeKey.exitCode !== 0) {
      throw httpError(
        `Failed to stage restore key: ${writeKey.stderr || writeKey.stdout}`,
        500,
      );
    }

    const writePending = await spawnDocker(
      [
        "exec",
        "-i",
        target.name,
        "sh",
        "-c",
        `umask 077 && cat > ${SNAPSHOT_MOUNT_PATH}/.pending_restore`,
      ],
      `${chosen.id}|${targetScope}\n`,
    );
    if (writePending.exitCode !== 0) {
      await spawnDocker([
        "exec",
        target.name,
        "rm",
        "-f",
        `${SNAPSHOT_MOUNT_PATH}/.restore_key`,
      ]);
      throw httpError(
        `Failed to stage pending restore: ${writePending.stderr || writePending.stdout}`,
        500,
      );
    }

    // 3. Restart the container so PID 1 runs /snapshot_hook.sh before VNC/PTY boots
    await execFilePromise("docker", ["restart", target.name]);

    // 4. Wait for /snapshot_hook.sh to report completion in .restore_status
    const deadline = Date.now() + RESTORE_TIMEOUT_MS;
    let statusText = "";

    while (Date.now() < deadline) {
      const poll = await spawnDocker([
        "exec",
        target.name,
        "cat",
        `${SNAPSHOT_MOUNT_PATH}/.restore_status`,
      ]);
      if (poll.exitCode === 0 && poll.stdout) {
        statusText = poll.stdout.trim();
        break;
      }
      await new Promise((r) => setTimeout(r, RESTORE_POLL_MS));
    }

    // Best-effort cleanup of status file and any leftover secrets
    await spawnDocker([
      "exec",
      target.name,
      "rm",
      "-f",
      `${SNAPSHOT_MOUNT_PATH}/.restore_status`,
      `${SNAPSHOT_MOUNT_PATH}/.restore_key`,
      `${SNAPSHOT_MOUNT_PATH}/.pending_restore`,
    ]).catch(() => {});

    if (!statusText) {
      throw httpError(
        `Timed out waiting for container "${target.name}" to complete snapshot restore.`,
        504,
      );
    }

    if (statusText.startsWith("err:")) {
      throw httpError(
        `Snapshot restore failed: ${statusText.slice(4)}`,
        500,
      );
    }

    // Allow VNC / PTY services to finish launching after the hook completes
    await new Promise((r) => setTimeout(r, 3_000));

    broadcast("container:updated", {
      name: target.name,
      status: "running",
      action: "restored",
      snapshotId: chosen.short_id,
    });

    return {
      containerName: target.name,
      restoredSnapshotId: chosen.short_id,
      preRestoreSnapshot,
    };
  });
}

/**
 * Permanently deletes a single snapshot from a running container's restic repository via
 * `restic forget --prune`, removes its cached SQLite row, and broadcasts `snapshot:deleted`.
 *
 * @param identifier - Container name or short Docker ID owning the snapshot.
 * @param snapshotId - Hexadecimal restic snapshot ID (6-64 chars, short ID or unique prefix).
 * @returns A promise resolving to `{ containerName, deletedSnapshotId }`.
 *
 * @example
 * ```ts
 * await deleteSnapshot("dev-pc", "a1b2c3d4");
 * ```
 */
export async function deleteSnapshot(
  identifier: string,
  snapshotId: string,
): Promise<{ containerName: string; deletedSnapshotId: string }> {
  if (!snapshotId || !SNAPSHOT_ID_REGEX.test(snapshotId)) {
    throw httpError(
      "Invalid snapshot ID. Must be a 6-64 character hexadecimal restic snapshot ID.",
      400,
    );
  }

  const target = await inspectContainerTarget(identifier);

  return withSnapshotLock(target.name, async () => {
    if (target.status !== "running") {
      throw httpError(
        `Container "${target.name}" is ${target.status}. Start it before deleting a snapshot.`,
        409,
      );
    }

    const repo = await getOrCreateRepo(target.volumeName, target.name);
    await ensureRepoInitialized(target.name, repo);

    const allSnaps = await fetchResticSnapshots(target.name, repo.repoPassword);
    const matches = allSnaps.filter(
      (s) =>
        s.short_id.toLowerCase() === snapshotId.toLowerCase() ||
        s.id.toLowerCase() === snapshotId.toLowerCase() ||
        s.id.toLowerCase().startsWith(snapshotId.toLowerCase()),
    );

    if (matches.length === 0) {
      throw httpError(
        `Snapshot "${snapshotId}" not found for container "${target.name}".`,
        404,
      );
    }
    if (matches.length > 1) {
      throw httpError(
        `Snapshot prefix "${snapshotId}" is ambiguous (${matches.length} matches). Provide the full snapshot ID.`,
        400,
      );
    }

    const chosen = matches[0];
    const forgetRes = await execRestic(target.name, repo.repoPassword, [
      "forget",
      "--prune",
      "--quiet",
      chosen.id,
    ]);
    if (forgetRes.exitCode !== 0) {
      throw httpError(
        `Failed to delete snapshot: ${forgetRes.stderr || forgetRes.stdout}`,
        500,
      );
    }

    await Snapshot.destroy({
      where: { volumeName: target.volumeName, snapshotId: chosen.short_id },
    });

    broadcast("snapshot:deleted", {
      containerName: target.name,
      snapshotId: chosen.short_id,
    });

    return { containerName: target.name, deletedSnapshotId: chosen.short_id };
  });
}

/**
 * Builds an inspection preview for a snapshot including metadata, restic size/file stats,
 * diff summary against the immediately preceding snapshot (up to 150 entries), and `/root` file listing.
 *
 * @param identifier - Container name or short Docker ID owning the snapshot.
 * @param snapshotId - Hexadecimal restic snapshot ID (6-64 chars, short ID or unique prefix).
 * @returns A promise resolving to `{ containerName, snapshot, stats, diff, rootFiles }`.
 *
 * @example
 * ```ts
 * const preview = await previewSnapshot("dev-pc", "a1b2c3d4");
 * ```
 */
export async function previewSnapshot(
  identifier: string,
  snapshotId: string,
): Promise<{
  containerName: string;
  snapshot: SnapshotInfo & { paths: string[] };
  stats: { totalSize: number; totalFileCount: number } | null;
  diff: {
    previousId: string | null;
    added: number;
    removed: number;
    changed: number;
    entries: Array<{ path: string; modifier: string }>;
    truncated: boolean;
  };
  rootFiles: Array<{
    name: string;
    path: string;
    type: string;
    size: number;
    mode: string;
  }>;
}> {
  if (!snapshotId || !SNAPSHOT_ID_REGEX.test(snapshotId)) {
    throw httpError(
      "Invalid snapshot ID. Must be a 6-64 character hexadecimal restic snapshot ID.",
      400,
    );
  }

  const target = await inspectContainerTarget(identifier);

  return withSnapshotLock(target.name, async () => {
    if (target.status !== "running") {
      throw httpError(
        `Container "${target.name}" is ${target.status}. Start it to preview a snapshot.`,
        409,
      );
    }

    const repo = await getOrCreateRepo(target.volumeName, target.name);
    await ensureRepoInitialized(target.name, repo);

    const allSnaps = await fetchResticSnapshots(target.name, repo.repoPassword);
    const matchIndexes = allSnaps
      .map((s, idx) => ({ s, idx }))
      .filter(
        ({ s }) =>
          s.short_id.toLowerCase() === snapshotId.toLowerCase() ||
          s.id.toLowerCase() === snapshotId.toLowerCase() ||
          s.id.toLowerCase().startsWith(snapshotId.toLowerCase()),
      );

    if (matchIndexes.length === 0) {
      throw httpError(
        `Snapshot "${snapshotId}" not found for container "${target.name}".`,
        404,
      );
    }
    if (matchIndexes.length > 1) {
      throw httpError(
        `Snapshot prefix "${snapshotId}" is ambiguous (${matchIndexes.length} matches). Provide the full snapshot ID.`,
        400,
      );
    }

    const { s: chosen, idx } = matchIndexes[0];
    const prevSnap = idx > 0 ? allSnaps[idx - 1] : null;
    const dbMatch = await Snapshot.findOne({
      where: { volumeName: target.volumeName, snapshotId: chosen.short_id },
    });

    const tagTitle = parseTagValue(chosen.tags, "title:");
    const tagKind = parseTagValue(chosen.tags, "kind:") as SnapshotKind | null;
    const title = dbMatch?.title ?? tagTitle ?? "snapshot";
    const kind: SnapshotKind =
      dbMatch?.kind ??
      (tagKind && ["initial", "manual", "daily", "pre-restore"].includes(tagKind)
        ? tagKind
        : "manual");
    const scope = inferScope(chosen, dbMatch?.scope as SnapshotScope | undefined);

    // 1. Snapshot stats
    let stats: { totalSize: number; totalFileCount: number } | null = null;
    const statsRes = await execRestic(target.name, repo.repoPassword, [
      "stats",
      chosen.id,
      "--json",
    ]);
    if (statsRes.exitCode === 0 && statsRes.stdout) {
      try {
        const st = JSON.parse(statsRes.stdout) as {
          total_size?: number;
          total_file_count?: number;
        };
        stats = {
          totalSize: st.total_size ?? 0,
          totalFileCount: st.total_file_count ?? 0,
        };
      } catch {
        // ignore parse failure
      }
    }

    // 2. Diff against previous snapshot (capped at 150 entries)
    const MAX_DIFF_ENTRIES = 150;
    const diffEntries: Array<{ path: string; modifier: string }> = [];
    let added = 0;
    let removed = 0;
    let changed = 0;
    let diffTruncated = false;

    if (prevSnap) {
      const diffRes = await execRestic(target.name, repo.repoPassword, [
        "diff",
        "--json",
        prevSnap.id,
        chosen.id,
      ]);
      if (diffRes.exitCode === 0 && diffRes.stdout) {
        for (const line of diffRes.stdout.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const msg = JSON.parse(trimmed) as {
              message_type?: string;
              path?: string;
              modifier?: string;
              changed_files?: number;
              added?: { files?: number; dirs?: number; others?: number };
              removed?: { files?: number; dirs?: number; others?: number };
            };
            if (msg.message_type === "change" && msg.path && msg.modifier) {
              if (diffEntries.length < MAX_DIFF_ENTRIES) {
                diffEntries.push({ path: msg.path, modifier: msg.modifier });
              } else {
                diffTruncated = true;
              }
            } else if (msg.message_type === "statistics") {
              changed = msg.changed_files ?? 0;
              added =
                (msg.added?.files ?? 0) +
                (msg.added?.dirs ?? 0) +
                (msg.added?.others ?? 0);
              removed =
                (msg.removed?.files ?? 0) +
                (msg.removed?.dirs ?? 0) +
                (msg.removed?.others ?? 0);
            }
          } catch {
            // ignore non-JSON lines
          }
        }
      }
    }

    // 3. Top-level & user files inside /root (capped at 150 entries)
    const MAX_ROOT_FILES = 150;
    const rootFiles: Array<{
      name: string;
      path: string;
      type: string;
      size: number;
      mode: string;
    }> = [];
    const lsRes = await execRestic(target.name, repo.repoPassword, [
      "ls",
      chosen.id,
      "/root",
      "--json",
    ]);
    if (lsRes.exitCode === 0 && lsRes.stdout) {
      for (const line of lsRes.stdout.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const node = JSON.parse(trimmed) as {
            message_type?: string;
            struct_type?: string;
            name?: string;
            path?: string;
            type?: string;
            size?: number;
            mode?: number;
          };
          if (node.message_type === "snapshot" || node.struct_type === "snapshot") {
            continue;
          }
          if (!node.path || node.path === "/root") continue;
          // Limit depth to 2 levels under /root so preview stays concise and fast
          const rel = node.path.slice("/root/".length);
          if (rel.split("/").length > 2) continue;
          rootFiles.push({
            name: node.name ?? rel,
            path: node.path,
            type: node.type ?? "file",
            size: node.size ?? 0,
            mode: node.mode !== undefined ? (node.mode & 0o777).toString(8).padStart(3, "0") : "---",
          });
          if (rootFiles.length >= MAX_ROOT_FILES) break;
        } catch {
          // ignore non-JSON lines
        }
      }
    }

    return {
      containerName: target.name,
      snapshot: {
        id: chosen.short_id,
        fullId: chosen.id,
        title,
        kind,
        scope,
        changes: dbMatch?.changesCount ?? (prevSnap ? added + removed + changed : null),
        createdAt: new Date(chosen.time).toISOString(),
        paths: chosen.paths ?? [],
      },
      stats,
      diff: {
        previousId: prevSnap?.short_id ?? null,
        added,
        removed,
        changed,
        entries: diffEntries,
        truncated: diffTruncated,
      },
      rootFiles,
    };
  });
}

/**
 * Deletes host-side SQLite {@link Snapshot} and {@link SnapshotRepo} metadata rows for one or more
 * deleted snapshot volumes.
 *
 * @param volumeNames - Array of Docker snapshot volume names whose metadata should be purged.
 * @returns A promise that resolves once matching rows are destroyed.
 *
 * @example
 * ```ts
 * await deleteSnapshotMetadata(["a2compute_dev-pc"]);
 * ```
 */
export async function deleteSnapshotMetadata(volumeNames: string[]): Promise<void> {
  if (volumeNames.length === 0) return;
  await Snapshot.destroy({ where: { volumeName: volumeNames } });
  await SnapshotRepo.destroy({ where: { volumeName: volumeNames } });
}
