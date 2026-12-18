/**
 * Low-level Restic CLI transport, repository initialization, locking, and
 * snapshot metadata parsing helpers.
 *
 * Extracted from `snapshotManager.ts` to keep Docker/restic process mechanics
 * cleanly decoupled from snapshot scheduling, restore orchestration, and DB sync.
 */

import {
  SNAPSHOT_MOUNT_PATH,
  SHARED_MOUNT_ROOT,
} from "../config";
import { execFilePromise, spawnDocker } from "./dockerCli";
import type { SnapshotRepo } from "../db/models";
import type { SnapshotScope } from "../types";

// --- Scope path & exclusion presets ---

export const FILES_CONFIGS_PATHS = ["/root", "/home", "/etc", "/opt", "/usr/local"];

export const FILES_CONFIGS_EXCLUDES = [
  SHARED_MOUNT_ROOT,
  "/etc/hosts",
  "/etc/resolv.conf",
  "/etc/hostname",
  "/usr/local/bin/restic",
];

export const FULL_SYSTEM_EXCLUDES = [
  SNAPSHOT_MOUNT_PATH,
  SHARED_MOUNT_ROOT,
  "/proc",
  "/sys",
  "/dev",
  "/run",
  "/tmp",
  "/var/tmp",
  "/var/cache/apt/archives",
  "/etc/hosts",
  "/etc/resolv.conf",
  "/etc/hostname",
  "/.dockerenv",
];

// --- Types ---

export interface ContainerTarget {
  name: string;
  status: string;
  volumeName: string;
}

export interface ResticSnapshotRaw {
  id: string;
  short_id: string;
  time: string;
  paths?: string[];
  tags?: string[];
}

// --- Per-container serialization lock ---

const containerLocks = new Map<string, Promise<void>>();

/**
 * Serializes all snapshot and restore operations targeting the same container so concurrent
 * scheduler runs, manual snapshots, and restores never race on the restic repository.
 *
 * @param containerName - Canonical container name acting as the mutex key.
 * @param fn - Async critical-section callback to execute exclusively for `containerName`.
 * @returns A promise resolving to the return value of `fn`.
 *
 * @example
 * ```ts
 * const snapshot = await withSnapshotLock("dev-pc", async () => {
 *   return takeResticBackup();
 * });
 * ```
 */
export async function withSnapshotLock<T>(
  containerName: string,
  fn: () => Promise<T>,
): Promise<T> {
  const prev = containerLocks.get(containerName) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((r) => {
    release = r;
  });
  containerLocks.set(containerName, current);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (containerLocks.get(containerName) === current) {
      containerLocks.delete(containerName);
    }
  }
}

// --- Tag & formatting utilities ---

/**
 * Creates an `Error` annotated with an HTTP status code for snapshot service failures.
 *
 * @param message - Human-readable error message.
 * @param status - HTTP status code (e.g., `404`, `409`, `500`).
 * @returns An `Error` instance with a numeric `status` property.
 *
 * @example
 * ```ts
 * throw httpError("Container not found", 404);
 * ```
 */
export function httpError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

/**
 * Sanitizes a user-supplied snapshot title by stripping unsafe characters and truncating to 80 characters.
 *
 * @param raw - Optional raw snapshot title string.
 * @param fallback - Fallback title returned when `raw` is empty or strips to empty.
 * @returns A sanitized snapshot title string.
 *
 * @example
 * ```ts
 * const title = sanitizeTitle("before upgrade!", "manual-2026-12-18");
 * ```
 */
export function sanitizeTitle(raw: string | undefined, fallback: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return fallback;
  return trimmed.replace(/[^a-zA-Z0-9_.: -]/g, "-").slice(0, 80) || fallback;
}

/**
 * Converts a snapshot title into a restic-tag-safe token by replacing whitespace and commas with underscores.
 *
 * @param title - Human-readable snapshot title.
 * @returns Tag-safe string up to 80 characters suitable for `--tag title:<value>`.
 *
 * @example
 * ```ts
 * const safe = tagSafeTitle("pre deploy, v2"); // "pre_deploy_v2"
 * ```
 */
export function tagSafeTitle(title: string): string {
  return title.replace(/[\s,]+/g, "_").slice(0, 80);
}

/**
 * Formats a `Date` as a UTC `YYYY-MM-DD` date tag.
 *
 * @param d - Date instance to format.
 * @returns ISO date string (`YYYY-MM-DD`).
 *
 * @example
 * ```ts
 * const tag = formatDateTag(new Date()); // "2026-12-18"
 * ```
 */
export function formatDateTag(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Formats a `Date` as a filename- and tag-safe UTC timestamp (`YYYY-MM-DD_HH-MM-SS`).
 *
 * @param d - Date instance to format.
 * @returns Formatted UTC datetime tag string.
 *
 * @example
 * ```ts
 * const stamp = formatDateTimeTag(new Date()); // "2026-12-18_20-15-00"
 * ```
 */
export function formatDateTimeTag(d: Date): string {
  return d.toISOString().replace("T", "_").slice(0, 19).replace(/:/g, "-");
}

/**
 * Extracts the suffix of the first restic tag matching the given `prefix`.
 *
 * @param tags - Optional list of restic snapshot tags (e.g., `["kind:manual", "scope:full-system"]`).
 * @param prefix - Tag key prefix including delimiter (e.g., `"scope:"`).
 * @returns The tag value after `prefix`, or `null` if no matching tag exists.
 *
 * @example
 * ```ts
 * const kind = parseTagValue(["kind:daily"], "kind:"); // "daily"
 * ```
 */
export function parseTagValue(tags: string[] | undefined, prefix: string): string | null {
  if (!Array.isArray(tags)) return null;
  const hit = tags.find((t) => t.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
}

/**
 * Infers the {@link SnapshotScope} (`"files-configs"` or `"full-system"`) for a restic snapshot
 * using the cached DB scope first, then restic tags, then captured root paths.
 *
 * @param raw - Raw restic snapshot JSON metadata entry.
 * @param dbScope - Optional scope value already persisted in SQLite.
 * @returns The resolved {@link SnapshotScope}.
 *
 * @example
 * ```ts
 * const scope = inferScope(rawSnapshot, cachedRow?.scope);
 * ```
 */
export function inferScope(
  raw: ResticSnapshotRaw,
  dbScope?: SnapshotScope,
): SnapshotScope {
  if (dbScope === "full-system" || dbScope === "files-configs") return dbScope;
  const tagScope = parseTagValue(raw.tags, "scope:");
  if (tagScope === "full-system" || tagScope === "files-configs") return tagScope;
  if (Array.isArray(raw.paths) && raw.paths.includes("/")) return "full-system";
  return "files-configs";
}

// --- Docker + Restic CLI wrappers ---

/**
 * Inspects a Docker container by name or ID and verifies that it has a persistent snapshot volume
 * mounted at {@link SNAPSHOT_MOUNT_PATH}. Throws a 404 or 409 HTTP error if absent.
 *
 * @param identifier - Container name or short Docker ID to inspect.
 * @returns A promise resolving to a {@link ContainerTarget} containing canonical `name`, `status`, and `volumeName`.
 *
 * @example
 * ```ts
 * const target = await inspectContainerTarget("dev-pc");
 * ```
 */
export async function inspectContainerTarget(
  identifier: string,
): Promise<ContainerTarget> {
  let raw: string;
  try {
    raw = await execFilePromise("docker", ["inspect", identifier]);
  } catch (err) {
    const msg = (err as Error).message;
    if (msg.includes("No such object") || msg.includes("No such container")) {
      throw httpError(`Container "${identifier}" not found.`, 404);
    }
    throw err;
  }

  const parsed = JSON.parse(raw) as Array<{
    Name?: string;
    State?: { Status?: string };
    Mounts?: Array<{ Type?: string; Name?: string; Destination?: string }>;
  }>;
  const info = parsed[0];
  if (!info) throw httpError(`Container "${identifier}" not found.`, 404);

  const rawName = info.Name ?? identifier;
  const name = rawName.startsWith("/") ? rawName.slice(1) : rawName;
  const status = info.State?.Status ?? "unknown";
  const snapMount = (info.Mounts ?? []).find(
    (m) => m.Type === "volume" && m.Destination === SNAPSHOT_MOUNT_PATH && m.Name,
  );

  if (!snapMount?.Name) {
    throw httpError(
      `Container "${name}" does not have a persistent snapshot volume mounted at ${SNAPSHOT_MOUNT_PATH}. Recreate the PC to enable snapshots.`,
      409,
    );
  }

  return { name, status, volumeName: snapMount.Name };
}

/**
 * Executes `restic` inside a running container via `docker exec -i`, supplying the repository
 * password strictly over stdin (`--password-file /dev/stdin`).
 *
 * @param containerName - Canonical name of the running target container.
 * @param repoPassword - Host-side restic repository encryption password.
 * @param resticArgs - Restic subcommand and flag arguments appended after repo/cache flags.
 * @returns A promise resolving to `{ stdout, stderr, exitCode }` from the restic invocation.
 *
 * @example
 * ```ts
 * const res = await execRestic("dev-pc", repo.repoPassword, ["snapshots", "--json"]);
 * ```
 */
export async function execRestic(
  containerName: string,
  repoPassword: string,
  resticArgs: string[],
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const args = [
    "exec",
    "-i",
    containerName,
    "restic",
    "--repo",
    SNAPSHOT_MOUNT_PATH,
    "--password-file",
    "/dev/stdin",
    "--cache-dir",
    "/tmp/restic-cache",
    ...resticArgs,
  ];
  const res = await spawnDocker(args, `${repoPassword}\n`);

  if (
    res.exitCode !== 0 &&
    (res.stderr.includes("executable file not found") ||
      res.stderr.includes("not found in $PATH"))
  ) {
    throw httpError(
      `restic is not installed inside "${containerName}". Rebuild the Docker images with scripts/build-docker-images.sh.`,
      500,
    );
  }

  return res;
}

/**
 * Checks whether a restic `config` file already exists inside the container's mounted snapshot volume.
 *
 * @param containerName - Canonical name of the running container to inspect.
 * @returns A promise resolving to `true` if `${SNAPSHOT_MOUNT_PATH}/config` exists, otherwise `false`.
 *
 * @example
 * ```ts
 * const initialized = await repoConfigExists("dev-pc");
 * ```
 */
export async function repoConfigExists(containerName: string): Promise<boolean> {
  const res = await spawnDocker([
    "exec",
    containerName,
    "test",
    "-f",
    `${SNAPSHOT_MOUNT_PATH}/config`,
  ]);
  return res.exitCode === 0;
}

/**
 * Ensures the restic repository on a container's snapshot volume is root-only (`chmod 700`),
 * initialized, and readable using the host-stored {@link SnapshotRepo} password.
 *
 * @param containerName - Canonical name of the running container.
 * @param repo - Persisted {@link SnapshotRepo} record containing `repoPassword`.
 * @returns A promise that resolves once the repository is verified or newly initialized.
 *
 * @example
 * ```ts
 * await ensureRepoInitialized("dev-pc", repo);
 * ```
 */
export async function ensureRepoInitialized(
  containerName: string,
  repo: SnapshotRepo,
): Promise<void> {
  // Enforce strict root-only directory permissions inside the container
  await spawnDocker([
    "exec",
    containerName,
    "chmod",
    "700",
    SNAPSHOT_MOUNT_PATH,
  ]);

  const hasConfig = await repoConfigExists(containerName);
  if (hasConfig) {
    const check = await execRestic(containerName, repo.repoPassword, [
      "cat",
      "config",
    ]);
    if (check.exitCode !== 0) {
      throw httpError(
        `Snapshot repository for "${containerName}" failed key verification or is corrupted.`,
        500,
      );
    }
    return;
  }

  const initRes = await execRestic(containerName, repo.repoPassword, [
    "init",
    "--quiet",
  ]);
  if (initRes.exitCode !== 0) {
    throw httpError(
      `Failed to initialize snapshot repository: ${initRes.stderr || initRes.stdout}`,
      500,
    );
  }
}

/**
 * Lists all restic snapshots stored in a container's repository in ascending chronological order (oldest first).
 *
 * @param containerName - Canonical name of the running container.
 * @param repoPassword - Host-side restic repository encryption password.
 * @returns A promise resolving to an array of {@link ResticSnapshotRaw} entries sorted oldest-first.
 *
 * @example
 * ```ts
 * const snapshots = await fetchResticSnapshots("dev-pc", repo.repoPassword);
 * ```
 */
export async function fetchResticSnapshots(
  containerName: string,
  repoPassword: string,
): Promise<ResticSnapshotRaw[]> {
  const res = await execRestic(containerName, repoPassword, [
    "snapshots",
    "--json",
  ]);
  if (res.exitCode !== 0) {
    throw httpError(
      `Failed to list snapshots: ${res.stderr || res.stdout}`,
      500,
    );
  }
  const parsed = res.stdout ? (JSON.parse(res.stdout) as ResticSnapshotRaw[]) : [];
  if (!Array.isArray(parsed)) return [];
  return parsed.sort(
    (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime(),
  );
}

/**
 * Computes the total number of changed, added, and removed filesystem entries between two
 * restic snapshots by invoking `restic diff --json`.
 *
 * @param containerName - Canonical name of the running container.
 * @param repoPassword - Host-side restic repository encryption password.
 * @param prevId - Earlier restic snapshot ID (short or full hex).
 * @param nextId - Later restic snapshot ID (short or full hex).
 * @returns A promise resolving to the total count of changed entries, or `null` if diff statistics are unavailable.
 *
 * @example
 * ```ts
 * const delta = await computeDiffCount("dev-pc", repo.repoPassword, "a1b2c3d4", "e5f6g7h8");
 * ```
 */
export async function computeDiffCount(
  containerName: string,
  repoPassword: string,
  prevId: string,
  nextId: string,
): Promise<number | null> {
  const res = await execRestic(containerName, repoPassword, [
    "diff",
    "--json",
    prevId,
    nextId,
  ]);
  if (res.exitCode !== 0 || !res.stdout) return null;

  for (const line of res.stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const msg = JSON.parse(trimmed) as {
        message_type?: string;
        changed_files?: number;
        added?: { files?: number; dirs?: number; others?: number };
        removed?: { files?: number; dirs?: number; others?: number };
      };
      if (msg.message_type === "statistics") {
        return (
          (msg.changed_files ?? 0) +
          (msg.added?.files ?? 0) +
          (msg.added?.dirs ?? 0) +
          (msg.added?.others ?? 0) +
          (msg.removed?.files ?? 0) +
          (msg.removed?.dirs ?? 0) +
          (msg.removed?.others ?? 0)
        );
      }
    } catch {
      // ignore non-JSON progress lines
    }
  }
  return null;
}
