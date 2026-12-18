/**
 * HTTP helpers for Docker network management endpoints.
 */

import { resolveApiBase } from "./utils.js";
import { apiFetch } from "./fleetApi.js";

/**
 * Resolves the API base URL using the current browser hostname or environment override.
 *
 * @returns {string} Base URL for API requests without a trailing slash.
 */
const base = () => resolveApiBase(null);

/**
 * Fetches all Docker networks managed by the vncAPI backend.
 *
 * @returns {Promise<Array<object>>} Array of Docker network descriptor objects.
 * @example
 * ```js
 * const networks = await fetchNetworks();
 * console.log(networks.map((n) => n.name));
 * ```
 */
export async function fetchNetworks() {
  const res = await apiFetch(`${base()}/api/networks`);
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "Failed to fetch networks");
  return data.networks;
}

/**
 * Creates a new Docker network on the host.
 *
 * @param {string} name - Unique name for the new Docker network.
 * @param {string} [driver="bridge"] - Docker network driver (e.g. `"bridge"`, `"overlay"`).
 * @returns {Promise<object>} API response payload containing creation confirmation and network metadata.
 * @example
 * ```js
 * await createNetwork("agent-mesh", "bridge");
 * ```
 */
export async function createNetwork(name, driver = "bridge") {
  const res = await apiFetch(`${base()}/api/networks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, driver }),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "Failed to create network");
  return data;
}

/**
 * Deletes an existing Docker network by name.
 *
 * @param {string} name - Name of the Docker network to delete.
 * @returns {Promise<object>} API response payload confirming network removal.
 * @example
 * ```js
 * await deleteNetwork("agent-mesh");
 * ```
 */
export async function deleteNetwork(name) {
  const res = await apiFetch(
    `${base()}/api/networks/${encodeURIComponent(name)}`,
    {
      method: "DELETE",
    },
  );
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "Failed to delete network");
  return data;
}

/**
 * Connects a container to a Docker network.
 *
 * @param {string} networkName - Target Docker network name.
 * @param {string} containerName - Name or ID of the container to attach.
 * @returns {Promise<object>} API response payload confirming the attachment.
 * @example
 * ```js
 * await connectContainer("agent-mesh", "pc-alpha");
 * ```
 */
export async function connectContainer(networkName, containerName) {
  const res = await apiFetch(
    `${base()}/api/networks/${encodeURIComponent(networkName)}/connect`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ container: containerName }),
    },
  );
  const data = await res.json();
  if (!data.success)
    throw new Error(data.error || "Failed to connect container");
  return data;
}

/**
 * Disconnects a container from a Docker network.
 *
 * @param {string} networkName - Target Docker network name.
 * @param {string} containerName - Name or ID of the container to detach.
 * @returns {Promise<object>} API response payload confirming the detachment.
 * @example
 * ```js
 * await disconnectContainer("agent-mesh", "pc-alpha");
 * ```
 */
export async function disconnectContainer(networkName, containerName) {
  const res = await apiFetch(
    `${base()}/api/networks/${encodeURIComponent(networkName)}/disconnect`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ container: containerName }),
    },
  );
  const data = await res.json();
  if (!data.success)
    throw new Error(data.error || "Failed to disconnect container");
  return data;
}
