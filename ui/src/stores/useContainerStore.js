/**
 * Container store — manages the list of VNC/terminal containers (agents).
 *
 * Startup sequence:
 *   1. Pinia plugin in main.js restores state from localStorage automatically.
 *   2. fetchFromApi()   — async, reconciles with live Docker state via vncAPI DB (runs in App.vue onMounted)
 *
 * Containers use a flat list with workspaceId as a FK, matching the vncAPI DB schema.
 * Each container is stored in the "agent shape" the rest of the app already uses.
 */

import { defineStore } from "pinia";
import { useWorkspaceStore } from "./useWorkspaceStore.js";
import { useAuthStore } from "./useAuthStore.js";
import { resolveApiBase } from "../helpers/utils.js";
import { apiFetch, fetchContainers } from "../helpers/fleetApi.js";

// --- Field mapping: vncAPI DB Container → agent shape ---
/**
 * Maps a raw vncAPI database container record into the normalized "agent" object shape
 * consumed throughout the UI components and stores.
 *
 * @param {object} c - Raw container record returned by the vncAPI REST or WebSocket endpoints.
 * @returns {object} Normalized agent-shaped container descriptor.
 */
function dbToAgent(c) {
  return {
    id: c.uuid || c.id, // uuid is the stable unique identifier; fallback to id
    containerId: c.dockerId || c.containerId || "",
    name: c.name,
    hostname: c.hostname || "localhost",
    port: c.port || c.vncPort || null,
    termPort: c.termPort || null,
    audioPort: c.audioPort || null,
    password: c.password || "",
    type: c.type || "desktop",
    pending: c.pending ?? false,
    status: c.status || null,
    workspaceId: c.workspaceId || null,
    os: "Linux",
    width: c.width || 1024,
    height: c.height || 768,
    isOwner: Boolean(c.isOwner),
    isCollab: Boolean(c.isCollab),
    ownerPrincipalId: c.ownerPrincipalId || null,
    uid: c.uid ?? null,
    myRole: c.myRole || null,
    myPermissions: Array.isArray(c.myPermissions) ? c.myPermissions : null,
  };
}

/**
 * Pinia container store factory managing the fleet of VNC/terminal containers,
 * workspace filtering, WebSocket upserts, and readiness polling.
 *
 * @returns {object} Reactive Pinia container store instance.
 * @example
 * ```js
 * const containerStore = useContainerStore();
 * await containerStore.fetchFromApi();
 * const activeList = containerStore.activeContainers;
 * ```
 */
export const useContainerStore = defineStore("container", {
  /**
   * Initializes reactive container list and active readiness-polling handle registry.
   *
   * @returns {{ containers: Array<object>, pollIntervals: Record<string, ReturnType<typeof setInterval>> }} Initial container store state.
   */
  state: () => ({
    /** @type {Array} flat list of agent-shaped container objects */
    containers: [],
    /** @type {Record<string, ReturnType<typeof setInterval>>} polling handles keyed by container id */
    pollIntervals: {},
  }),

  getters: {
    /**
     * Returns containers belonging to the currently active workspace,
     * or all containers when no workspace is selected.
     *
     * @returns {Array<object>} Filtered array of agent-shaped containers.
     */
    activeContainers() {
      const wsStore = useWorkspaceStore();
      const activeId = wsStore.activeWorkspaceId;
      return activeId
        ? this.containers.filter((c) => c.workspaceId === activeId)
        : this.containers;
    },

    /**
     * Returns accepted shared or invited PCs granted to the current user (excluding owned PCs).
     *
     * @returns {Array<object>} Array of collaborator containers.
     */
    collabContainers() {
      const authStore = useAuthStore();
      return this.containers.filter(
        (c) => Boolean(c.isCollab) && !authStore.isOwnerOf(c),
      );
    },

    /**
     * Returns a lookup function that finds a container by UUID (`id`), Docker ID (`containerId`), or `name`.
     *
     * @param {object} state - Pinia container store state.
     * @returns {(id: string) => (object|undefined)} Lookup helper accepting an identifier and returning the matched container.
     */
    getContainer: (state) => (id) =>
      state.containers.find(
        (c) => c.id === id || c.containerId === id || c.name === id,
      ),

    /**
     * Returns a lookup function that resolves the workspace object containing a given container.
     *
     * @param {object} state - Pinia container store state.
     * @returns {(id: string) => (object|null)} Lookup helper returning the owning workspace or `null`.
     */
    getWorkspaceForContainer: (state) => (id) => {
      const c = state.containers.find(
        (c) => c.id === id || c.containerId === id,
      );
      if (!c || !c.workspaceId) return null;
      return (
        useWorkspaceStore().workspaces.find((w) => w.id === c.workspaceId) ||
        null
      );
    },
  },

  actions: {
    // --- API sync ---

    /**
     * Fetches containers from the vncAPI database and reconciles them with local state:
     * prunes containers no longer visible, merges mutable fields on existing records,
     * appends newly discovered containers, and starts polling for pending ones.
     *
     * @returns {Promise<void>} Resolves once local container state has been reconciled.
     * @example
     * ```js
     * await containerStore.fetchFromApi();
     * ```
     */
    async fetchFromApi() {
      try {
        const apiContainers = await fetchContainers(null);
        if (!apiContainers.length) {
          this.containers = [];
          return;
        }

        const apiById = new Map(apiContainers.map((c) => [c.id, c]));
        const apiByName = new Map(apiContainers.map((c) => [c.name, c]));

        // Prune containers no longer visible/granted to this principal
        for (let i = this.containers.length - 1; i >= 0; i--) {
          const local = this.containers[i];
          if (!apiById.has(local.id) && !apiByName.has(local.name)) {
            this.stopPolling(local.id || local.name);
            this.containers.splice(i, 1);
          }
        }

        // Update or merge existing
        for (const local of this.containers) {
          const remote = apiById.get(local.id) || apiByName.get(local.name);
          if (remote) {
            // Update mutable fields from API
            local.workspaceId = remote.workspaceId || local.workspaceId;
            // Never re-apply stale pending:true from DB over a locally-known-ready container
            local.pending =
              local.pending === false
                ? false
                : (remote.pending ?? local.pending);
            local.port = remote.port || remote.vncPort || local.port;
            local.termPort = remote.termPort || local.termPort;
            local.audioPort = remote.audioPort || local.audioPort || null;
            local.hostname = remote.hostname || local.hostname;
            if (remote.status) local.status = remote.status;
            // Adopt the DB UUID as the canonical id
            if (remote.id) local.id = remote.id;
            local.isOwner = Boolean(remote.isOwner);
            local.isCollab = Boolean(remote.isCollab);
            local.ownerPrincipalId = remote.ownerPrincipalId || null;
            local.uid = remote.uid ?? null;
            local.myRole = remote.myRole || null;
            local.myPermissions = Array.isArray(remote.myPermissions)
              ? remote.myPermissions
              : null;
          }
        }

        // Add containers from API that don't exist locally
        const localIds = new Set(this.containers.map((c) => c.id));
        const localNames = new Set(this.containers.map((c) => c.name));
        for (const remote of apiContainers) {
          if (!localIds.has(remote.id) && !localNames.has(remote.name)) {
            const agent = dbToAgent(remote);
            this.containers.push(agent);
            // Start polling immediately for any pending containers discovered
            // from the API — initPolling() runs before fetchFromApi() so it
            // cannot see these newly-added entries.
            if (agent.pending) this.startPolling(agent.id || agent.name);
          }
        }
      } catch (e) {
        console.warn("[containerStore] fetchFromApi error:", e.message);
      }
    },

    // --- Mutations ---

    /**
     * Adds or merges a container into the store and starts readiness polling if `agent.pending` is `true`.
     *
     * @param {object} agent - Normalized agent-shaped container object.
     * @returns {void}
     * @example
     * ```js
     * containerStore.addContainer({ id: "u-1", name: "pc-1", pending: true });
     * ```
     */
    addContainer(agent) {
      const existing = this.containers.findIndex(
        (c) => c.id === agent.id || c.name === agent.name,
      );
      if (existing !== -1) {
        this.containers[existing] = { ...this.containers[existing], ...agent };
      } else {
        this.containers.push({ os: "Linux", ...agent });
      }
      if (agent.pending) this.startPolling(agent.id || agent.name);
    },

    /**
     * Removes a container from the store and stops any active readiness poll.
     * Matches against `id` (UUID), `name`, or `containerId` (Docker ID).
     *
     * @param {string|null} id - Container UUID or primary store ID.
     * @param {string|null} [name=null] - Optional container name fallback for matching.
     * @param {string|null} [dockerId=null] - Optional Docker container ID fallback for matching.
     * @returns {void}
     */
    removeContainer(id, name = null, dockerId = null) {
      const candidates = [id, name, dockerId].filter(Boolean);
      for (const key of candidates) this.stopPolling(key);
      const idx = this.containers.findIndex((c) =>
        candidates.some(
          (key) => c.id === key || c.name === key || c.containerId === key,
        ),
      );
      if (idx !== -1) {
        const removed = this.containers[idx];
        this.stopPolling(removed.id);
        this.stopPolling(removed.name);
        if (removed.containerId) this.stopPolling(removed.containerId);
        this.containers.splice(idx, 1);
      }
    },

    /**
     * Renames a container in the local store.
     *
     * @param {string} id - Container UUID or current name.
     * @param {string} newName - New display/container name to assign.
     * @returns {void}
     */
    renameContainer(id, newName) {
      const c = this.containers.find((c) => c.id === id || c.name === id);
      if (c) {
        c.name = newName;
      }
    },

    // --- Polling ---

    /**
     * Polls `GET /api/container/:name/ready` every 2 seconds until `pending` becomes `false`.
     *
     * @param {string} containerId - Container store identifier (UUID or container name).
     * @returns {void}
     */
    startPolling(containerId) {
      if (this.pollIntervals[containerId]) return;

      const poll = async () => {
        const agent = this.containers.find(
          (c) => c.id === containerId || c.name === containerId,
        );
        if (!agent || !agent.pending) {
          this.stopPolling(containerId);
          return;
        }
        const identifier = agent.containerId || agent.name;
        try {
          const res = await apiFetch(
            `${resolveApiBase(agent.hostname)}/api/container/${identifier}/ready?port=${agent.port}&type=${agent.type || "desktop"}`,
          );
          const data = await res.json();
          if (data.success && data.ready) {
            agent.pending = false;
            this.stopPolling(containerId);
          }
        } catch {
          // API unreachable — mark as ready so the UI doesn't spin forever
          agent.pending = false;
          this.stopPolling(containerId);
        }
      };

      poll();
      this.pollIntervals[containerId] = setInterval(poll, 2000);
    },

    /**
     * Stops readiness polling for a container and removes its interval handle.
     *
     * @param {string} containerId - Container store identifier whose poll timer should be cleared.
     * @returns {void}
     */
    stopPolling(containerId) {
      if (this.pollIntervals[containerId]) {
        clearInterval(this.pollIntervals[containerId]);
        delete this.pollIntervals[containerId];
      }
    },

    /**
     * Upserts a container from a raw API/DB-shaped object received over WebSocket.
     * Converts via `dbToAgent`, then selectively merges non-empty fields or appends a new record.
     *
     * @param {object} rawData - API-shaped container payload from a WebSocket broadcast.
     * @returns {void}
     * @example
     * ```js
     * containerStore.syncContainer(event.data);
     * ```
     */
    syncContainer(rawData) {
      const incoming = dbToAgent(rawData);
      const idx = this.containers.findIndex(
        (c) =>
          (incoming.id && c.id === incoming.id) ||
          (incoming.containerId && c.containerId === incoming.containerId) ||
          c.name === incoming.name ||
          c.containerId === rawData.name, // broadcast name may be a Docker short ID
      );
      if (idx !== -1) {
        const existing = this.containers[idx];
        // Always apply status from the broadcast
        if (rawData.status !== undefined) existing.status = rawData.status;
        // Never re-raise pending if the container was already known to be ready.
        // container:created can arrive late (after polling cleared pending=false).
        if (rawData.pending !== undefined) {
          existing.pending =
            existing.pending === false ? false : incoming.pending;
        }
        // Stopped containers are never pending regardless of DB value
        if (rawData.status === "stopped" || rawData.status === "exited") {
          existing.pending = false;
        }
        // Only overwrite fields that are genuinely present in the payload
        // (avoids nullifying port/hostname when broadcast is a sparse status update)
        if (rawData.port || rawData.vncPort) existing.port = incoming.port;
        if (rawData.termPort) existing.termPort = incoming.termPort;
        if (rawData.audioPort) existing.audioPort = incoming.audioPort;
        if (rawData.workspaceId !== undefined)
          existing.workspaceId = incoming.workspaceId;
        if (rawData.hostname) existing.hostname = incoming.hostname;
        if (rawData.dockerId || rawData.containerId)
          existing.containerId = incoming.containerId;
        if (rawData.uuid || rawData.id) existing.id = incoming.id;
        if (rawData.password) existing.password = incoming.password;
        if (rawData.type) existing.type = incoming.type;
        if (rawData.width) existing.width = incoming.width;
        if (rawData.height) existing.height = incoming.height;
        if (rawData.isOwner !== undefined) existing.isOwner = Boolean(rawData.isOwner);
        if (rawData.isCollab !== undefined) existing.isCollab = Boolean(rawData.isCollab);
        if (rawData.ownerPrincipalId !== undefined)
          existing.ownerPrincipalId = rawData.ownerPrincipalId;
        if (rawData.uid !== undefined) existing.uid = rawData.uid;
      } else {
        const authStore = useAuthStore();
        if (authStore.isOwnerOf(incoming)) {
          incoming.isOwner = true;
          incoming.isCollab = false;
        }
        this.containers.push(incoming);
        if (incoming.pending) this.startPolling(incoming.id);
      }
    },

    /**
     * Clears stale interval references from persisted state and starts readiness polling
     * for all containers currently marked as `pending`.
     *
     * @returns {void}
     */
    initPolling() {
      this.pollIntervals = {}; // clear stale handles restored from persisted state
      for (const c of this.containers) {
        if (c.pending) this.startPolling(c.id || c.name);
      }
    },
  },
});
