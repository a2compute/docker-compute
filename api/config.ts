/**
 * Shared constants and validation helpers for the vncAPI service.
 * Import from here instead of repeating magic values across route handlers.
 */

import { Response } from "express";

// --- Port constants ---

/** VNC WebSocket port exposed inside every container. */
export const VNC_CONTAINER_PORT = 6080;

/** ttyd terminal port exposed inside every container. */
export const TERM_CONTAINER_PORT = 7080;

/** WebSocket audio streaming server port exposed inside every container. */
export const AUDIO_CONTAINER_PORT = 5050;

/** Default screen resolution passed to the VNC container via environment variable. */
export const VNC_DEFAULT_RESOLUTION = "1024x768";

// --- Image names ---

/** Default Docker image for desktop (noVNC) containers. */
export const DEFAULT_IMAGE_NAME = "a2compute-desktop";

/** Docker image for terminal-only containers. */
export const TERMINAL_IMAGE_NAME = "a2compute-terminal";

// --- Limits ---

/** Maximum number of containers that can be created in a single batch request. */
export const MAX_BATCH_COUNT = 10;

/** Timeout (ms) used when HTTP-probing a port for readiness. */
export const HTTP_PROBE_TIMEOUT_MS = 1000;

/** Loopback address used for all local port probes and WebSocket targets. */
export const LOCALHOST = "127.0.0.1";

// --- Snapshot constants ---

/** Path inside every PC container where its persistent snapshot volume mounts. */
export const SNAPSHOT_MOUNT_PATH = "/var/lib/a2compute-snapshots";

/** Prefix for per-PC Docker snapshot volumes: `a2compute_<PC_NAME>`. */
export const SNAPSHOT_VOLUME_PREFIX = "a2compute_";

/** Interval between automatic snapshots per PC (24 hours). */
export const SNAPSHOT_DAILY_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** How often the background scheduler checks if any PC needs a daily snapshot. */
export const SNAPSHOT_SCHEDULER_POLL_MS = 15 * 60 * 1000;

/** Validates a restic snapshot ID (short 8-char or full 64-char hex). */
export const SNAPSHOT_ID_REGEX = /^[a-fA-F0-9]{6,64}$/;

/** Maximum number of snapshots retained per PC before truncating the oldest. */
export const MAX_SNAPSHOTS_PER_PC = 10;

// --- IAM, Sharing & Collaboration constants ---

/** Granular per-PC permission scopes. */
export const ALL_PC_PERMISSIONS = [
  "pc:view",
  "pc:gui",
  "pc:exec",
  "pc:files:read",
  "pc:files:write",
  "pc:snapshots:read",
  "pc:snapshots:write",
  "pc:snapshots:restore",
  "pc:snapshots:delete",
  "pc:lifecycle",
  "pc:iam:admin",
] as const;

export type PcPermission = (typeof ALL_PC_PERMISSIONS)[number];
export type PcRole = "owner" | "operator" | "contributor" | "viewer" | "custom";

/** Default permission sets for named roles. */
export const ROLE_PERMISSION_MAP: Record<Exclude<PcRole, "custom">, PcPermission[]> = {
  owner: [...ALL_PC_PERMISSIONS],
  operator: [
    "pc:view",
    "pc:gui",
    "pc:exec",
    "pc:files:read",
    "pc:files:write",
    "pc:snapshots:read",
    "pc:snapshots:write",
    "pc:snapshots:restore",
    "pc:snapshots:delete",
    "pc:lifecycle",
  ],
  contributor: [
    "pc:view",
    "pc:gui",
    "pc:exec",
    "pc:files:read",
    "pc:files:write",
    "pc:snapshots:read",
    "pc:snapshots:write",
  ],
  viewer: ["pc:view", "pc:files:read", "pc:snapshots:read"],
};

/** Root mount point inside containers for shared folders. */
export const SHARED_MOUNT_ROOT = "/mnt/shared";

/** Prefix for Docker named volumes backing shared folders. */
export const SHARE_VOLUME_PREFIX = "a2compute_share_";

/** Validates share/principal/channel names. */
export const SLUG_REGEX = /^[a-zA-Z0-9_-]{1,48}$/;

// --- Validation regexes ---

/** Validates a container identifier (name or short ID). Max 64 chars. */
export const IDENTIFIER_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

/** Validates a new container name before creation. Max 63 chars. */
export const NAME_REGEX = /^[a-zA-Z0-9_-]{1,63}$/;

// --- Validation helpers ---

/**
 * Validates a container identifier (name or short Docker ID) and sends a 400 JSON error response when invalid.
 *
 * @param id - Container name or short Docker ID to validate.
 * @param res - Express response used to send the 400 error payload if validation fails.
 * @returns `true` if `id` matches {@link IDENTIFIER_REGEX}, otherwise `false` after writing the 400 response.
 *
 * @example
 * ```ts
 * if (!validateIdentifier(req.params.identifier, res)) return;
 * ```
 */
export function validateIdentifier(id: string, res: Response): boolean {
  if (!id || !IDENTIFIER_REGEX.test(id)) {
    res.status(400).json({
      success: false,
      error:
        "Invalid container identifier. Must be 1-64 chars: alphanumeric, underscore, or hyphen only.",
    });
    return false;
  }
  return true;
}

/**
 * Validates a new container name prior to creation and sends a 400 JSON error response when invalid.
 *
 * @param name - Proposed container name to validate.
 * @param res - Express response used to send the 400 error payload if validation fails.
 * @returns `true` if `name` matches {@link NAME_REGEX}, otherwise `false` after writing the 400 response.
 *
 * @example
 * ```ts
 * if (!validateName(req.body.name, res)) return;
 * ```
 */
export function validateName(name: string, res: Response): boolean {
  if (!name || !NAME_REGEX.test(name)) {
    res.status(400).json({
      success: false,
      error:
        "Invalid container name. Must be 1-63 chars: alphanumeric, underscore, or hyphen only.",
    });
    return false;
  }
  return true;
}
