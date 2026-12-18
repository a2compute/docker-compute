/**
 * Shared type definitions used across the vncAPI.
 * Import specific types from here rather than re-declaring them per file.
 */

/** Container image variant — desktop has VNC + audio, terminal has only ttyd. */
export type ContainerType = "desktop" | "terminal";

/** Mouse buttons supported by xdotool. */
export type MouseButton = "left" | "right" | "middle";

/** Scroll directions supported by xdotool. */
export type ScrollDirection = "up" | "down" | "left" | "right";

/** Standard API envelope returned by every route. */
export interface ApiResponse {
  success: boolean;
  error?: string;
  message?: string;
}

/** Metadata returned when a container is created or cloned. */
export interface ContainerResult {
  containerId: string;
  name: string;
  hostname?: string;
  port: number;
  termPort: number;
  audioPort: number | null;
  password: string;
  type: ContainerType;
  width: number;
  height: number;
  snapshotVolume?: string;
}

/** Snapshot origin kind. */
export type SnapshotKind = "initial" | "manual" | "daily" | "pre-restore";

/** Snapshot coverage scope. */
export type SnapshotScope = "files-configs" | "full-system";

/** Public snapshot item returned by snapshot listing endpoints. */
export interface SnapshotInfo {
  id: string;
  fullId: string;
  title: string;
  kind: SnapshotKind;
  scope: SnapshotScope;
  changes: number | null;
  createdAt: string;
}

/** Identity kind for IAM principals. */
export type PrincipalKind = "user" | "agent";

/** Authenticated principal attached to Express requests. */
export interface AuthenticatedPrincipal {
  id: string;
  name: string;
  kind: PrincipalKind;
  isSystemOwner: boolean;
  /** True when bound to a registered `UserAccount` (can own workspaces, PCs, and API keys). */
  hasAccount: boolean;
  /** Linked `UserAccounts.id` when authenticated as a registered account. */
  uid: number | null;
  /** Linked account display name / email metadata for UI/profile responses. */
  displayName?: string | null;
  email?: string | null;
  scopedContainerName: string | null;
  authMethod: "session" | "sso" | "apikey" | "publickey" | "bootstrap";
}

/** Payload returned by resumeContainer(). */
export interface ResumeResult {
  action: "already_running" | "unpaused" | "started";
  message: string;
  state: string;
}

/** Result shape from execDockerCommand() inside computerController. */
export interface CommandResult {
  success: boolean;
  output: string;
  exitCode: number;
}

/** Result returned by takeScreenshot(). */
export interface ScreenshotResult {
  success: boolean;
  computerId: string;
  image: string;
  timestamp: string;
}

/** Spec passed to startBatchContainers — one entry per container to create. */
export interface ContainerSpec {
  port: number;
  name: string;
  type: ContainerType;
  imageName?: string;
  password?: string;
  width?: number | string;
  height?: number | string;
}
