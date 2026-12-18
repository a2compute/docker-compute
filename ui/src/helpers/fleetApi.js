/**
 * HTTP helpers for all vncAPI endpoints.
 * Pure async functions — no Vue reactivity.
 * Callers handle store updates after the call resolves.
 */

import { resolveApiBase } from "./utils.js";

// --- Session token helpers ---

const SESSION_TOKEN_KEY = "a2c_session_token";

/**
 * Retrieves the persisted browser session token from `localStorage`.
 *
 * @returns {string|null} Stored bearer session token, or `null` when unavailable or running outside a browser.
 * @example
 * ```js
 * const token = getBrowserSessionToken();
 * ```
 */
export function getBrowserSessionToken() {
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(SESSION_TOKEN_KEY) || null;
}

/**
 * Persists or clears the browser session token in `localStorage`.
 *
 * @param {string|null|undefined} token - Session token to save, or falsy value to remove it.
 * @returns {void}
 * @example
 * ```js
 * setBrowserSessionToken("a2c_sess_abc123");
 * setBrowserSessionToken(null); // clear session
 * ```
 */
export function setBrowserSessionToken(token) {
  if (typeof localStorage === "undefined") return;
  if (token) localStorage.setItem(SESSION_TOKEN_KEY, token);
  else localStorage.removeItem(SESSION_TOKEN_KEY);
}

/**
 * Builds an HTTP headers object merging the Bearer `Authorization` header (when signed in)
 * with any caller-supplied headers.
 *
 * @param {Record<string, string>} [extra={}] - Additional HTTP headers to include.
 * @returns {Record<string, string>} Merged headers dictionary.
 * @example
 * ```js
 * const headers = authHeaders({ "Content-Type": "application/json" });
 * ```
 */
export function authHeaders(extra = {}) {
  const token = getBrowserSessionToken();
  return token ? { Authorization: `Bearer ${token}`, ...extra } : { ...extra };
}

/**
 * Performs an authenticated `fetch` request with the current browser session token injected.
 *
 * @param {string} url - Target request URL.
 * @param {RequestInit} [options={}] - Standard `fetch` options; custom headers are merged with auth headers.
 * @returns {Promise<Response>} Underlying Fetch API `Response` promise.
 * @example
 * ```js
 * const res = await apiFetch("http://localhost:3813/api/containers");
 * ```
 */
export function apiFetch(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: authHeaders(options.headers || {}),
  });
}

// --- Container lifecycle ---

/**
 * Starts one or more containers via the streaming Server-Sent Events batch endpoint.
 * Invokes `onContainer(record)` for each container as soon as it is created and saved to the DB.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {object} params - Batch container provisioning parameters.
 * @param {string} params.name - Base name for the container(s).
 * @param {string} params.type - Container profile type (e.g. `"desktop"`, `"terminal"`).
 * @param {string} params.password - VNC/container access password.
 * @param {number} params.count - Number of containers to provision in the batch.
 * @param {number} [params.width] - Initial virtual display width in pixels.
 * @param {number} [params.height] - Initial virtual display height in pixels.
 * @param {string|null} [params.workspaceId] - Target workspace UUID to associate containers with.
 * @param {object} [opts={}] - Streaming callback options.
 * @param {(record: object) => void} [opts.onContainer] - Callback invoked for each newly created container record.
 * @returns {Promise<{ containers: Array<object> }>} Object containing all created container records.
 * @example
 * ```js
 * const { containers } = await addContainersBatch(
 *   null,
 *   { name: "worker", type: "desktop", password: "secret", count: 2, workspaceId: "ws-1" },
 *   { onContainer: (c) => console.log("Created", c.name) },
 * );
 * ```
 */
export async function addContainersBatch(
  hostname,
  params,
  { onContainer } = {},
) {
  const base = resolveApiBase(hostname);
  const { name, type, password, count, width, height, workspaceId } = params;
  const response = await apiFetch(`${base}/api/start-containers-batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      type,
      password,
      count,
      width,
      height,
      workspaceId: workspaceId || null,
    }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || "Failed to start VNC container(s)");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const containers = [];
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const msg = JSON.parse(line.slice(6));
      if (msg.type === "container") {
        containers.push(msg.data);
        onContainer?.(msg.data);
      } else if (msg.type === "done") {
        return { containers };
      } else if (msg.type === "error") {
        throw new Error(msg.error);
      }
    }
  }
  return { containers };
}

/**
 * Starts a stopped or paused container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker container ID.
 * @returns {Promise<object>} Parsed JSON response from the start endpoint.
 * @example
 * ```js
 * await startContainer(null, "agent-01");
 * ```
 */
export async function startContainer(hostname, identifier) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/container/${identifier}/start`, {
    method: "POST",
  });
  return res.json();
}

/**
 * Stops a running container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker container ID.
 * @returns {Promise<object>} Parsed JSON response from the stop endpoint.
 * @example
 * ```js
 * await stopContainer(null, "agent-01");
 * ```
 */
export async function stopContainer(hostname, identifier) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/container/${identifier}/stop`, {
    method: "POST",
  });
  return res.json();
}

/**
 * Restarts a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker container ID.
 * @returns {Promise<object>} Parsed JSON response from the restart endpoint.
 * @example
 * ```js
 * await restartContainer(null, "agent-01");
 * ```
 */
export async function restartContainer(hostname, identifier) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/container/${identifier}/restart`, {
    method: "POST",
  });
  return res.json();
}

/**
 * Sends a `DELETE` request to stop and permanently remove a container.
 * Failures are not parsed here so callers can still clean up local store state.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container ID or container name.
 * @returns {Promise<void>} Resolves once the delete request completes.
 * @example
 * ```js
 * await deleteContainer(null, "agent-01");
 * ```
 */
export async function deleteContainer(hostname, identifier) {
  const base = resolveApiBase(hostname);
  await apiFetch(`${base}/api/container/${identifier}`, {
    method: "DELETE",
  });
}

/**
 * Clones an existing container into a new container instance.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {object} payload - Clone request parameters.
 * @param {string} payload.source - Source container name or ID to clone.
 * @param {string} payload.name - Name for the newly cloned container.
 * @param {string} payload.modelType - Container profile type for the clone.
 * @param {string|null} [payload.workspaceId] - Optional destination workspace UUID.
 * @returns {Promise<{ success: boolean, data: object }>} Parsed JSON response containing the cloned container record.
 * @example
 * ```js
 * const res = await cloneContainer(null, {
 *   source: "agent-01",
 *   name: "agent-01-copy",
 *   modelType: "desktop",
 *   workspaceId: "ws-1",
 * });
 * ```
 */
export async function cloneContainer(
  hostname,
  { source, name, modelType, workspaceId },
) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/container/clone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source,
      name,
      modelType,
      workspaceId: workspaceId || null,
    }),
  });
  return res.json();
}

// --- Workspace API (vncAPI DB layer) ---

/**
 * Fetches all workspaces visible to the authenticated principal from the vncAPI database.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<Array<{ id: string, name: string, icon: string|null, containerCount?: number }>>} Array of workspace records.
 * @example
 * ```js
 * const workspaces = await fetchWorkspaces(null);
 * ```
 */
export async function fetchWorkspaces(hostname) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/workspaces`);
  const data = await res.json();
  return data.workspaces || [];
}

/**
 * Fetches all containers visible to the authenticated principal from the vncAPI database.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<Array<object>>} Array of raw container database records.
 * @example
 * ```js
 * const containers = await fetchContainers(null);
 * ```
 */
export async function fetchContainers(hostname) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/containers`);
  const data = await res.json();
  return data.containers || [];
}

/**
 * Creates a new workspace in the vncAPI database.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {object} payload - Workspace creation payload.
 * @param {string} payload.name - Display name for the new workspace.
 * @param {string|null} [payload.icon] - Optional base64 data URL or icon string.
 * @returns {Promise<{ id: string, name: string, icon: string|null }>} Newly created workspace object.
 * @example
 * ```js
 * const ws = await createWorkspaceApi(null, { name: "Research Lab", icon: null });
 * ```
 */
export async function createWorkspaceApi(hostname, { name, icon }) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/workspaces`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, icon: icon || null }),
  });
  const data = await res.json();
  if (!data.success)
    throw new Error(data.error || "Failed to create workspace");
  return data.workspace;
}

/**
 * Updates a workspace's name and/or icon.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} id - Workspace UUID to update.
 * @param {{ name?: string, icon?: string|null }} updates - Partial workspace fields to patch.
 * @returns {Promise<{ id: string, name: string, icon: string|null }>} Updated workspace record.
 * @example
 * ```js
 * await updateWorkspaceApi(null, "ws-1", { name: "Production Fleet" });
 * ```
 */
export async function updateWorkspaceApi(hostname, id, updates) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/workspaces/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  const data = await res.json();
  if (!data.success)
    throw new Error(data.error || "Failed to update workspace");
  return data.workspace;
}

/**
 * Deletes a workspace and force-removes all containers belonging to it.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} id - Workspace UUID to delete.
 * @returns {Promise<void>} Resolves once the delete request completes.
 * @example
 * ```js
 * await deleteWorkspaceApi(null, "ws-1");
 * ```
 */
export async function deleteWorkspaceApi(hostname, id) {
  const base = resolveApiBase(hostname);
  await apiFetch(`${base}/api/workspaces/${id}`, { method: "DELETE" });
}

// --- Snapshot API ---

/**
 * Parses a JSON Fetch `Response` and throws an `Error` if HTTP status is non-OK or `data.success` is falsy.
 *
 * @param {Response} res - Fetch API response instance.
 * @param {string} fallbackMsg - Default error message used when the server does not return `data.error`.
 * @returns {Promise<object>} Parsed JSON payload with `success: true`.
 */
async function parseJsonOrThrow(res, fallbackMsg) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    throw new Error(data.error || fallbackMsg);
  }
  return data;
}

/**
 * Lists all saved snapshots for a given container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @returns {Promise<object>} API response payload containing the container's snapshots list.
 * @example
 * ```js
 * const { snapshots } = await fetchSnapshots(null, "agent-01");
 * ```
 */
export async function fetchSnapshots(hostname, identifier) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/snapshots`,
  );
  return parseJsonOrThrow(res, "Failed to load snapshots");
}

/**
 * Creates a new filesystem or full-system snapshot for a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {object} [opts={}] - Snapshot creation options.
 * @param {string} [opts.title] - Optional human-readable label for the snapshot.
 * @param {boolean} [opts.fullSystem] - When `true`, captures a full-system snapshot instead of workspace-only.
 * @returns {Promise<object>} API response payload containing the created snapshot record.
 * @example
 * ```js
 * await createSnapshotApi(null, "agent-01", { title: "Before upgrade", fullSystem: true });
 * ```
 */
export async function createSnapshotApi(
  hostname,
  identifier,
  { title, fullSystem } = {},
) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/snapshots`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(title ? { title } : {}),
        ...(fullSystem ? { fullSystem: true } : {}),
      }),
    },
  );
  return parseJsonOrThrow(res, "Failed to create snapshot");
}

/**
 * Restores a container to a previously captured snapshot.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} snapshotId - Unique identifier of the snapshot to restore.
 * @returns {Promise<object>} API response payload confirming the restore operation.
 * @example
 * ```js
 * await restoreSnapshotApi(null, "agent-01", "snap-123");
 * ```
 */
export async function restoreSnapshotApi(hostname, identifier, snapshotId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
    { method: "POST" },
  );
  return parseJsonOrThrow(res, "Failed to restore snapshot");
}

/**
 * Permanently deletes a container snapshot.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} snapshotId - Unique identifier of the snapshot to delete.
 * @returns {Promise<object>} API response payload confirming deletion.
 * @example
 * ```js
 * await deleteSnapshotApi(null, "agent-01", "snap-123");
 * ```
 */
export async function deleteSnapshotApi(hostname, identifier, snapshotId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/snapshots/${encodeURIComponent(snapshotId)}`,
    { method: "DELETE" },
  );
  return parseJsonOrThrow(res, "Failed to delete snapshot");
}

/**
 * Fetches preview metadata and diff/file details for a specific snapshot.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} snapshotId - Unique identifier of the snapshot to preview.
 * @returns {Promise<object>} API response payload containing snapshot preview details.
 * @example
 * ```js
 * const preview = await previewSnapshotApi(null, "agent-01", "snap-123");
 * ```
 */
export async function previewSnapshotApi(hostname, identifier, snapshotId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/snapshots/${encodeURIComponent(snapshotId)}/preview`,
  );
  return parseJsonOrThrow(res, "Failed to preview snapshot");
}

// --- Multi-Agent IAM, Invites, Shares, Collaboration & Locks ---

/**
 * Fetches server authentication configuration (whether auth is required and whether accounts exist).
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<object>} Auth status payload (`authRequired`, `accountsExist`, etc.).
 * @example
 * ```js
 * const status = await fetchAuthStatusApi(null);
 * ```
 */
export async function fetchAuthStatusApi(hostname) {
  const base = resolveApiBase(hostname);
  const res = await fetch(`${base}/api/auth/status`);
  return parseJsonOrThrow(res, "Failed to load authentication status");
}

/**
 * Registers a new user account and returns the issued session credentials.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {object} payload - Account registration fields (username, password, displayName, email, etc.).
 * @returns {Promise<object>} API response payload containing `sessionKey` and created user/principal data.
 * @example
 * ```js
 * const res = await registerAccountApi(null, { username: "alice", password: "secret" });
 * ```
 */
export async function registerAccountApi(hostname, payload) {
  const base = resolveApiBase(hostname);
  const res = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, "Failed to register account");
}

/**
 * Authenticates an existing account and returns a new browser session key.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {object} payload - Login credentials (`username` and `password`).
 * @returns {Promise<object>} API response payload containing `sessionKey` and account details.
 * @example
 * ```js
 * const res = await loginAccountApi(null, { username: "alice", password: "secret" });
 * ```
 */
export async function loginAccountApi(hostname, payload) {
  const base = resolveApiBase(hostname);
  const res = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, "Failed to sign in");
}

/**
 * Revokes the current authenticated browser session on the server.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<object>} API response payload confirming logout.
 * @example
 * ```js
 * await logoutAccountApi(null);
 * ```
 */
export async function logoutAccountApi(hostname) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/auth/logout`, { method: "POST" });
  return parseJsonOrThrow(res, "Failed to sign out");
}

/**
 * Fetches the authenticated user's full profile metadata.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<object>} API response payload containing the user profile.
 * @example
 * ```js
 * const { user } = await fetchProfileApi(null);
 * ```
 */
export async function fetchProfileApi(hostname) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/auth/profile`);
  return parseJsonOrThrow(res, "Failed to load profile");
}

/**
 * Updates mutable fields on the authenticated user's profile.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {object} payload - Partial profile fields to update (e.g. `displayName`, `email`).
 * @returns {Promise<object>} API response payload containing the updated `user` object.
 * @example
 * ```js
 * await updateProfileApi(null, { displayName: "Alice Lin", email: "alice@example.com" });
 * ```
 */
export async function updateProfileApi(hostname, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/auth/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, "Failed to update profile");
}

/**
 * Changes the password for the currently signed-in account.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {object} payload - Password update payload (`currentPassword` and `newPassword`).
 * @returns {Promise<object>} API response payload confirming the password change.
 * @example
 * ```js
 * await changePasswordApi(null, { currentPassword: "old", newPassword: "new-strong-password" });
 * ```
 */
export async function changePasswordApi(hostname, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/auth/change-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, "Failed to update password");
}

/**
 * Lists all API keys owned by the current authenticated account.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<object>} API response payload containing the user's API key descriptors.
 * @example
 * ```js
 * const { apiKeys } = await fetchApiKeysApi(null);
 * ```
 */
export async function fetchApiKeysApi(hostname) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/auth/api-keys`);
  return parseJsonOrThrow(res, "Failed to load API keys");
}

/**
 * Creates a new API key for programmatic CLI or SDK access.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {object} payload - API key creation options (e.g. `name`, `scopes`, `expiresAt`).
 * @returns {Promise<object>} API response payload containing the newly issued API key record and secret.
 * @example
 * ```js
 * const created = await createApiKeyApi(null, { name: "CI Runner" });
 * ```
 */
export async function createApiKeyApi(hostname, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/auth/api-keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, "Failed to create API key");
}

/**
 * Revokes and deletes an API key by its identifier.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} keyId - Unique identifier of the API key to revoke.
 * @returns {Promise<object>} API response payload confirming revocation.
 * @example
 * ```js
 * await revokeApiKeyApi(null, "key-42");
 * ```
 */
export async function revokeApiKeyApi(hostname, keyId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/auth/api-keys/${encodeURIComponent(keyId)}`,
    {
      method: "DELETE",
    },
  );
  return parseJsonOrThrow(res, "Failed to delete API key");
}

/**
 * Retrieves the plaintext secret value for a stored API key.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} keyId - Unique identifier of the API key.
 * @returns {Promise<object>} API response payload containing the API key secret.
 * @example
 * ```js
 * const { secret } = await fetchApiKeySecretApi(null, "key-42");
 * ```
 */
export async function fetchApiKeySecretApi(hostname, keyId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/auth/api-keys/${encodeURIComponent(keyId)}/secret`,
  );
  return parseJsonOrThrow(res, "Failed to retrieve API key");
}

/**
 * Verifies the caller's identity and optionally checks effective permissions on a specific PC.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string|null} [pc=null] - Optional container name or ID to evaluate scoped permissions against.
 * @returns {Promise<object>} API response payload containing `principal`, `user`, and optional PC permissions.
 * @example
 * ```js
 * const me = await fetchWhoamiApi(null, "agent-01");
 * ```
 */
export async function fetchWhoamiApi(hostname, pc = null) {
  const base = resolveApiBase(hostname);
  const qs = pc ? `?pc=${encodeURIComponent(pc)}` : "";
  const res = await apiFetch(`${base}/api/auth/whoami${qs}`);
  return parseJsonOrThrow(res, "Failed to verify identity");
}

/**
 * Uploads or updates the authenticated user's profile avatar image.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string|null} img - Base64-encoded image data URL, or `null` to clear the avatar.
 * @returns {Promise<object>} API response payload containing the updated `user` record.
 * @example
 * ```js
 * await updateUserAvatarApi(null, "data:image/png;base64,...");
 * ```
 */
export async function updateUserAvatarApi(hostname, img) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/user/update-avatar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ img }),
  });
  return parseJsonOrThrow(res, "Failed to update profile avatar");
}

/**
 * Fetches all IAM access grants configured for a specific container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @returns {Promise<object>} API response payload containing the PC's access grant list.
 * @example
 * ```js
 * const { grants } = await fetchPcAccess(null, "agent-01");
 * ```
 */
export async function fetchPcAccess(hostname, identifier) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/access`,
  );
  return parseJsonOrThrow(res, "Failed to load PC access grants");
}

/**
 * Grants a principal (user or agent) role-based access to a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {object} payload - Access grant specification (principal identifier, role, permissions).
 * @returns {Promise<object>} API response payload containing the created access grant.
 * @example
 * ```js
 * await grantPcAccessApi(null, "agent-01", { principalId: "usr-2", role: "operator" });
 * ```
 */
export async function grantPcAccessApi(hostname, identifier, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/access`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJsonOrThrow(res, "Failed to grant access");
}

/**
 * Revokes a principal's access grant on a specific container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} principalId - Identifier of the principal whose access is being revoked.
 * @returns {Promise<object>} API response payload confirming revocation.
 * @example
 * ```js
 * await revokePcAccessApi(null, "agent-01", "usr-2");
 * ```
 */
export async function revokePcAccessApi(hostname, identifier, principalId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/access/${encodeURIComponent(principalId)}`,
    { method: "DELETE" },
  );
  return parseJsonOrThrow(res, "Failed to revoke access");
}

/**
 * Updates the role or permission scopes for an existing principal's container access grant.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} principalId - Identifier of the principal whose grant is being updated.
 * @param {object} payload - Updated role or permission fields.
 * @returns {Promise<object>} API response payload containing the updated grant.
 * @example
 * ```js
 * await updatePcAccessApi(null, "agent-01", "usr-2", { role: "viewer" });
 * ```
 */
export async function updatePcAccessApi(hostname, identifier, principalId, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/access/${encodeURIComponent(principalId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJsonOrThrow(res, "Failed to update access privileges");
}

/**
 * Lists all shareable link invitations created for a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @returns {Promise<object>} API response payload containing active and past invites.
 * @example
 * ```js
 * const { invites } = await fetchPcInvites(null, "agent-01");
 * ```
 */
export async function fetchPcInvites(hostname, identifier) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/invites`,
  );
  return parseJsonOrThrow(res, "Failed to load invites");
}

/**
 * Creates a new token-based collaboration invite link for a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {object} payload - Invite configuration (role, permissions, expiration, max uses).
 * @returns {Promise<object>} API response payload containing the generated invite record and token.
 * @example
 * ```js
 * const { invite } = await createPcInviteApi(null, "agent-01", { role: "viewer" });
 * ```
 */
export async function createPcInviteApi(hostname, identifier, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/invites`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJsonOrThrow(res, "Failed to create invite");
}

/**
 * Revokes an existing token-based container invite so it can no longer be redeemed.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} inviteId - Unique identifier of the invite to revoke.
 * @returns {Promise<object>} API response payload confirming revocation.
 * @example
 * ```js
 * await revokePcInviteApi(null, "agent-01", "inv-99");
 * ```
 */
export async function revokePcInviteApi(hostname, identifier, inviteId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/invites/${encodeURIComponent(inviteId)}`,
    { method: "DELETE" },
  );
  return parseJsonOrThrow(res, "Failed to revoke invite");
}

/**
 * Publicly inspects an invite token to preview target PC details and permissions prior to acceptance.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} token - Invite token from the shared URL.
 * @returns {Promise<object>} API response payload describing the invitation.
 * @example
 * ```js
 * const details = await inspectInviteApi(null, "tok_abc123");
 * ```
 */
export async function inspectInviteApi(hostname, token) {
  const base = resolveApiBase(hostname);
  const res = await fetch(`${base}/api/invites/${encodeURIComponent(token)}`);
  return parseJsonOrThrow(res, "Failed to load invite");
}

/**
 * Redeems a token-based invitation and provisions a collaborator session.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} token - Invite token to redeem.
 * @param {object} payload - Collaborator acceptance details (e.g. display name or credentials).
 * @returns {Promise<object>} API response payload containing the granted session and PC metadata.
 * @example
 * ```js
 * const res = await acceptInviteApi(null, "tok_abc123", { name: "Guest Reviewer" });
 * ```
 */
export async function acceptInviteApi(hostname, token, payload) {
  const base = resolveApiBase(hostname);
  const res = await fetch(
    `${base}/api/invites/${encodeURIComponent(token)}/accept`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJsonOrThrow(res, "Failed to accept invite");
}

/**
 * Fetches all shared folders managed by the authenticated account.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<object>} API response payload containing the list of shared folders.
 * @example
 * ```js
 * const { shares } = await fetchSharesApi(null);
 * ```
 */
export async function fetchSharesApi(hostname) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/shares`);
  return parseJsonOrThrow(res, "Failed to load shared folders");
}

/**
 * Creates a new shared folder volume that can be attached across multiple containers.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {object} payload - Shared folder creation options (e.g. `name`, `description`).
 * @returns {Promise<object>} API response payload containing the created shared folder record.
 * @example
 * ```js
 * await createShareApi(null, { name: "datasets" });
 * ```
 */
export async function createShareApi(hostname, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/shares`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, "Failed to create shared folder");
}

/**
 * Attaches an existing shared folder to a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} shareId - Unique identifier of the shared folder.
 * @param {object} payload - Attachment options (e.g. `containerName`, `mountPath`, `readOnly`).
 * @returns {Promise<object>} API response payload confirming attachment.
 * @example
 * ```js
 * await attachShareApi(null, "share-1", { containerName: "agent-01", readOnly: false });
 * ```
 */
export async function attachShareApi(hostname, shareId, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/shares/${encodeURIComponent(shareId)}/attach`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJsonOrThrow(res, "Failed to attach shared folder");
}

/**
 * Detaches a shared folder from a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} shareId - Unique identifier of the shared folder.
 * @param {string} containerName - Name of the container to detach from.
 * @returns {Promise<object>} API response payload confirming detachment.
 * @example
 * ```js
 * await detachShareApi(null, "share-1", "agent-01");
 * ```
 */
export async function detachShareApi(hostname, shareId, containerName) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/shares/${encodeURIComponent(shareId)}/detach`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ containerName }),
    },
  );
  return parseJsonOrThrow(res, "Failed to detach shared folder");
}

/**
 * Permanently deletes a shared folder.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} shareId - Unique identifier of the shared folder to delete.
 * @returns {Promise<object>} API response payload confirming deletion.
 * @example
 * ```js
 * await deleteShareApi(null, "share-1");
 * ```
 */
export async function deleteShareApi(hostname, shareId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/shares/${encodeURIComponent(shareId)}`,
    { method: "DELETE" },
  );
  return parseJsonOrThrow(res, "Failed to delete shared folder");
}

/**
 * Fetches active coordination locks held on a container (e.g. GUI or terminal input locks).
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @returns {Promise<object>} API response payload containing active lock records.
 * @example
 * ```js
 * const { locks } = await fetchPcLocksApi(null, "agent-01");
 * ```
 */
export async function fetchPcLocksApi(hostname, identifier) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/locks`,
  );
  return parseJsonOrThrow(res, "Failed to load locks");
}

/**
 * Acquires or renews a timed exclusive resource lock on a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} [resource="gui"] - Resource key to lock (e.g. `"gui"`, `"terminal"`).
 * @param {number} [ttlSeconds=120] - Lock lease duration in seconds.
 * @returns {Promise<object>} API response payload containing the acquired lock descriptor.
 * @example
 * ```js
 * await acquirePcLockApi(null, "agent-01", "gui", 180);
 * ```
 */
export async function acquirePcLockApi(
  hostname,
  identifier,
  resource = "gui",
  ttlSeconds = 120,
) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/locks/acquire`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resource, ttlSeconds }),
    },
  );
  return parseJsonOrThrow(res, "Failed to acquire lock");
}

/**
 * Releases a previously acquired resource lock on a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} [resource="gui"] - Resource key to release.
 * @returns {Promise<object>} API response payload confirming lock release.
 * @example
 * ```js
 * await releasePcLockApi(null, "agent-01", "gui");
 * ```
 */
export async function releasePcLockApi(hostname, identifier, resource = "gui") {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/locks/release`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resource }),
    },
  );
  return parseJsonOrThrow(res, "Failed to release lock");
}

// --- Direct Registered-User Invites & Notifications ---

/**
 * Lists direct registered-user invitations sent for a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @returns {Promise<object>} API response payload containing pending and past user invitations.
 * @example
 * ```js
 * const { invites } = await fetchPcUserInvites(null, "agent-01");
 * ```
 */
export async function fetchPcUserInvites(hostname, identifier) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/user-invites`,
  );
  return parseJsonOrThrow(res, "Failed to load user invitations");
}

/**
 * Sends a direct container collaboration invitation to a registered user by username or email.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {object} payload - Direct invite details (target username/email, role, permissions).
 * @returns {Promise<object>} API response payload containing the created user invite record.
 * @example
 * ```js
 * await createPcUserInviteApi(null, "agent-01", { username: "bob", role: "operator" });
 * ```
 */
export async function createPcUserInviteApi(hostname, identifier, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/user-invites`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJsonOrThrow(res, "Failed to invite user");
}

/**
 * Cancels a pending direct registered-user invitation for a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} inviteId - Unique identifier of the user invitation to cancel.
 * @returns {Promise<object>} API response payload confirming cancellation.
 * @example
 * ```js
 * await revokePcUserInviteApi(null, "agent-01", "uinv-7");
 * ```
 */
export async function revokePcUserInviteApi(hostname, identifier, inviteId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/user-invites/${encodeURIComponent(inviteId)}`,
    { method: "DELETE" },
  );
  return parseJsonOrThrow(res, "Failed to cancel user invitation");
}

/**
 * Fetches all notifications in the authenticated user's inbox.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<object>} API response payload containing the `notifications` array.
 * @example
 * ```js
 * const { notifications } = await fetchNotificationsApi(null);
 * ```
 */
export async function fetchNotificationsApi(hostname) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/notifications`);
  return parseJsonOrThrow(res, "Failed to load notifications");
}

/**
 * Marks a single notification as read.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} id - Unique notification identifier.
 * @returns {Promise<object>} API response payload containing the updated notification record.
 * @example
 * ```js
 * await markNotificationReadApi(null, "notif-12");
 * ```
 */
export async function markNotificationReadApi(hostname, id) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/notifications/${encodeURIComponent(id)}/read`,
    { method: "POST" },
  );
  return parseJsonOrThrow(res, "Failed to mark notification as read");
}

/**
 * Marks every unread notification in the user's inbox as read.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<object>} API response payload confirming the bulk update.
 * @example
 * ```js
 * await markAllNotificationsReadApi(null);
 * ```
 */
export async function markAllNotificationsReadApi(hostname) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/notifications/read-all`, {
    method: "POST",
  });
  return parseJsonOrThrow(res, "Failed to mark all notifications as read");
}

/**
 * Accepts a PC invitation associated with a notification item.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} id - Unique notification identifier.
 * @returns {Promise<object>} API response payload containing the updated notification and confirmation message.
 * @example
 * ```js
 * await acceptNotificationInviteApi(null, "notif-12");
 * ```
 */
export async function acceptNotificationInviteApi(hostname, id) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/notifications/${encodeURIComponent(id)}/accept`,
    { method: "POST" },
  );
  return parseJsonOrThrow(res, "Failed to accept invitation");
}

/**
 * Declines a PC invitation associated with a notification item.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} id - Unique notification identifier.
 * @returns {Promise<object>} API response payload containing the updated notification and confirmation message.
 * @example
 * ```js
 * await rejectNotificationInviteApi(null, "notif-12");
 * ```
 */
export async function rejectNotificationInviteApi(hostname, id) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/notifications/${encodeURIComponent(id)}/reject`,
    { method: "POST" },
  );
  return parseJsonOrThrow(res, "Failed to reject invitation");
}

// --- CLI Browser Single Sign-On (SSO) ---

/**
 * Fetches details for a pending CLI browser SSO authorization request.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} requestId - Unique SSO authorization request ID.
 * @returns {Promise<object>} API response payload describing the CLI client and requested scopes.
 * @example
 * ```js
 * const req = await fetchSsoRequestApi(null, "sso-req-88");
 * ```
 */
export async function fetchSsoRequestApi(hostname, requestId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/auth/sso/request/${encodeURIComponent(requestId)}`,
  );
  return parseJsonOrThrow(res, "Failed to load SSO authorization request");
}

/**
 * Approves a pending CLI browser SSO authorization request on behalf of the signed-in user.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} requestId - Unique SSO authorization request ID.
 * @param {object} [payload={}] - Optional approval options (e.g. session label or TTL).
 * @returns {Promise<object>} API response payload confirming SSO approval.
 * @example
 * ```js
 * await approveSsoRequestApi(null, "sso-req-88", { label: "MacBook Pro CLI" });
 * ```
 */
export async function approveSsoRequestApi(hostname, requestId, payload = {}) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/auth/sso/request/${encodeURIComponent(requestId)}/approve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJsonOrThrow(res, "Failed to approve SSO request");
}

/**
 * Denies a pending CLI browser SSO authorization request.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} requestId - Unique SSO authorization request ID.
 * @returns {Promise<object>} API response payload confirming denial.
 * @example
 * ```js
 * await denySsoRequestApi(null, "sso-req-88");
 * ```
 */
export async function denySsoRequestApi(hostname, requestId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/auth/sso/request/${encodeURIComponent(requestId)}/deny`,
    { method: "POST" },
  );
  return parseJsonOrThrow(res, "Failed to deny SSO request");
}

/**
 * Lists all active CLI SSO sessions issued for the authenticated user.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @returns {Promise<object>} API response payload containing active SSO session records.
 * @example
 * ```js
 * const { sessions } = await fetchSsoSessionsApi(null);
 * ```
 */
export async function fetchSsoSessionsApi(hostname) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/auth/sso/sessions`);
  return parseJsonOrThrow(res, "Failed to load SSO sessions");
}

/**
 * Revokes and deletes a CLI SSO session by its identifier.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} sessionId - Unique identifier of the SSO session to revoke.
 * @returns {Promise<object>} API response payload confirming deletion.
 * @example
 * ```js
 * await deleteSsoSessionApi(null, "sess-12");
 * ```
 */
export async function deleteSsoSessionApi(hostname, sessionId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/auth/sso/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" },
  );
  return parseJsonOrThrow(res, "Failed to delete SSO session");
}

// --- PC Cron & Task Schedules ---

/**
 * Lists all cron and scheduled tasks configured for a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @returns {Promise<object>} API response payload containing the container's schedules.
 * @example
 * ```js
 * const { schedules } = await listSchedulesApi(null, "agent-01");
 * ```
 */
export async function listSchedulesApi(hostname, identifier) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/schedules`,
  );
  return parseJsonOrThrow(res, "Failed to load schedules");
}

/**
 * Creates a new cron or recurring task schedule on a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {object} payload - Schedule definition (name, cron expression, command/action, enabled flag).
 * @returns {Promise<object>} API response payload containing the created schedule record.
 * @example
 * ```js
 * await createScheduleApi(null, "agent-01", {
 *   name: "Nightly backup",
 *   expression: "0 2 * * *",
 *   command: "tar -czf /tmp/backup.tgz /workspace",
 * });
 * ```
 */
export async function createScheduleApi(hostname, identifier, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/schedules`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJsonOrThrow(res, "Failed to create schedule");
}

/**
 * Updates an existing container task schedule.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} scheduleId - Unique identifier of the schedule to patch.
 * @param {object} payload - Partial schedule fields to update.
 * @returns {Promise<object>} API response payload containing the updated schedule record.
 * @example
 * ```js
 * await updateScheduleApi(null, "agent-01", "sched-5", { enabled: false });
 * ```
 */
export async function updateScheduleApi(hostname, identifier, scheduleId, payload) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/schedules/${encodeURIComponent(scheduleId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJsonOrThrow(res, "Failed to update schedule");
}

/**
 * Deletes a scheduled task from a container.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} scheduleId - Unique identifier of the schedule to delete.
 * @returns {Promise<object>} API response payload confirming deletion.
 * @example
 * ```js
 * await deleteScheduleApi(null, "agent-01", "sched-5");
 * ```
 */
export async function deleteScheduleApi(hostname, identifier, scheduleId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/schedules/${encodeURIComponent(scheduleId)}`,
    { method: "DELETE" },
  );
  return parseJsonOrThrow(res, "Failed to delete schedule");
}

/**
 * Immediately triggers an on-demand execution of an existing container schedule.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} scheduleId - Unique identifier of the schedule to execute now.
 * @returns {Promise<object>} API response payload containing the triggered run record.
 * @example
 * ```js
 * await runScheduleNowApi(null, "agent-01", "sched-5");
 * ```
 */
export async function runScheduleNowApi(hostname, identifier, scheduleId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/schedules/${encodeURIComponent(scheduleId)}/run`,
    { method: "POST" },
  );
  return parseJsonOrThrow(res, "Failed to run schedule");
}

/**
 * Fetches the execution history runs for a specific container schedule.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} identifier - Container name, UUID, or Docker ID.
 * @param {string} scheduleId - Unique identifier of the schedule.
 * @returns {Promise<object>} API response payload containing the list of schedule run logs.
 * @example
 * ```js
 * const { runs } = await listScheduleRunsApi(null, "agent-01", "sched-5");
 * ```
 */
export async function listScheduleRunsApi(hostname, identifier, scheduleId) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(
    `${base}/api/container/${encodeURIComponent(identifier)}/schedules/${encodeURIComponent(scheduleId)}/runs`,
  );
  return parseJsonOrThrow(res, "Failed to load schedule runs");
}

/**
 * Validates a 5-field cron expression on the backend and returns its next scheduled run previews.
 *
 * @param {string|null} hostname - Explicit API hostname, or `null` to auto-detect.
 * @param {string} expression - Cron expression string (e.g. `"0 2 * * *"`).
 * @returns {Promise<object>} API response payload with validation status and upcoming run timestamps.
 * @example
 * ```js
 * const validation = await validateCronApi(null, "0 2 * * *");
 * ```
 */
export async function validateCronApi(hostname, expression) {
  const base = resolveApiBase(hostname);
  const res = await apiFetch(`${base}/api/schedules/validate-cron`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expression }),
  });
  return parseJsonOrThrow(res, "Failed to validate cron expression");
}
