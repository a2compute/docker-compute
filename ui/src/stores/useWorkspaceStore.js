/**
 * Workspace store — manages the workspace list and which workspace is active.
 *
 * Startup sequence:
 *   1. Pinia plugin in main.js restores state from localStorage automatically.
 *   2. fetchFromApi() — async, reconciles with the vncAPI DB (runs in App.vue onMounted)
 */

import { defineStore } from "pinia";
import { useContainerStore } from "./useContainerStore.js";
import {
  fetchWorkspaces,
  createWorkspaceApi,
  updateWorkspaceApi,
  deleteWorkspaceApi,
} from "../helpers/fleetApi.js";

/**
 * Pinia workspace store factory managing the user's workspaces, active workspace
 * selection, CRUD operations, and WebSocket synchronization.
 *
 * @returns {object} Reactive Pinia workspace store instance.
 * @example
 * ```js
 * const wsStore = useWorkspaceStore();
 * await wsStore.fetchFromApi();
 * await wsStore.createWorkspace("Research Lab");
 * ```
 */
export const useWorkspaceStore = defineStore("workspace", {
  /**
   * Initializes reactive workspace list and currently selected workspace ID.
   *
   * @returns {{ workspaces: Array<{ id: string, name: string, icon: string|null }>, activeWorkspaceId: string|null }} Initial workspace store state.
   */
  state: () => ({
    /** @type {Array<{ id: string, name: string, icon: string|null }>} */
    workspaces: [],
    /** ID of the currently selected workspace. */
    activeWorkspaceId: null,
  }),

  getters: {
    /**
     * Returns the currently selected workspace object, falling back to the first workspace or `null`.
     *
     * @param {object} state - Pinia workspace store state.
     * @returns {{ id: string, name: string, icon: string|null }|null} Active workspace record, or `null` if none exist.
     */
    activeWorkspace: (state) =>
      state.workspaces.find((w) => w.id === state.activeWorkspaceId) ||
      state.workspaces[0] ||
      null,
  },

  actions: {
    /**
     * Upserts a workspace into local state and activates it automatically if it is the only workspace.
     *
     * @param {{ id: string, name: string, icon?: string|null }} ws - Workspace descriptor to insert or update.
     * @returns {void}
     */
    addToWorkspace(ws) {
      const idx = this.workspaces.findIndex((w) => w.id === ws.id);
      if (idx !== -1) {
        Object.assign(this.workspaces[idx], {
          name: ws.name,
          icon: ws.icon ?? this.workspaces[idx].icon,
        });
      } else {
        this.workspaces.push({
          id: ws.id,
          name: ws.name,
          icon: ws.icon || null,
        });
      }
      // if this is the only workspace, set it as active
      if (this.workspaces.length <= 1) {
        this.activeWorkspaceId = ws.id;
      }
    },

    /**
     * Fetches workspaces from the vncAPI and merges them authoritatively with local state.
     * Preserves `activeWorkspaceId` if it still exists; otherwise selects the first workspace.
     *
     * @returns {Promise<void>} Resolves once workspace state has synchronized from the API.
     * @example
     * ```js
     * await wsStore.fetchFromApi();
     * ```
     */
    async fetchFromApi() {
      try {
        const apiWorkspaces = await fetchWorkspaces(null);
        if (!apiWorkspaces.length) {
          this.workspaces = [];
          this.activeWorkspaceId = null;
          return;
        }

        // Merge: keep ordering from API, update existing records
        this.workspaces = apiWorkspaces.map((ws) => ({
          id: ws.id,
          name: ws.name,
          icon: ws.icon || null,
        }));

        // Preserve active workspace if it still exists; otherwise pick first
        if (!this.workspaces.some((w) => w.id === this.activeWorkspaceId)) {
          this.activeWorkspaceId = this.workspaces[0]?.id || null;
        }
      } catch (e) {
        console.warn("[workspaceStore] fetchFromApi error:", e.message);
      }
    },

    // --- Mutations ---

    /**
     * Creates a new workspace, persists it via the API, adds it to local state, and sets it active.
     *
     * @param {string} name - Unique display name for the workspace.
     * @param {string|null} [icon=null] - Optional base64 data URL or icon identifier.
     * @returns {Promise<{ id: string, name: string, icon: string|null }>} Newly created workspace object.
     * @example
     * ```js
     * const ws = await wsStore.createWorkspace("Production");
     * ```
     */
    async createWorkspace(name, icon = null) {
      const trimmed = name.trim();
      if (
        this.workspaces.some(
          (w) => w.name.toLowerCase() === trimmed.toLowerCase(),
        )
      ) {
        throw new Error(`A workspace named "${trimmed}" already exists.`);
      }
      const ws = await createWorkspaceApi(null, { name: trimmed, icon });
      this.addToWorkspace(ws);
      this.activeWorkspaceId = ws.id;
      return ws;
    },

    /**
     * Optimistically renames a workspace locally and persists the change to the backend API.
     *
     * @param {string} id - Workspace UUID to rename.
     * @param {string} newName - New display name for the workspace.
     * @returns {Promise<void>} Resolves after updating local state and dispatching the API patch.
     */
    async renameWorkspace(id, newName) {
      const ws = this.workspaces.find((w) => w.id === id);
      if (!ws) return;
      ws.name = newName;
      updateWorkspaceApi(null, id, { name: newName }).catch(() => {});
    },

    /**
     * Optimistically updates a workspace's icon locally and persists it to the backend API.
     *
     * @param {string} id - Workspace UUID to update.
     * @param {string|null} icon - Base64 data URL image or `null` to clear the icon.
     * @returns {Promise<void>} Resolves after updating local state and dispatching the API patch.
     */
    async updateWorkspaceIcon(id, icon) {
      const ws = this.workspaces.find((w) => w.id === id);
      if (!ws) return;
      ws.icon = icon || null;
      updateWorkspaceApi(null, id, { icon }).catch(() => {});
    },

    /**
     * Deletes a workspace from both local state and the backend API, immediately removing
     * all containers belonging to that workspace from `useContainerStore`.
     *
     * @param {string} id - Workspace UUID to delete.
     * @returns {Promise<void>} Resolves after updating local stores and dispatching the API delete request.
     * @example
     * ```js
     * await wsStore.deleteWorkspace("ws-1");
     * ```
     */
    async deleteWorkspace(id) {
      const idx = this.workspaces.findIndex((w) => w.id === id);
      if (idx === -1) return;
      this.workspaces.splice(idx, 1);
      if (this.activeWorkspaceId === id) {
        this.activeWorkspaceId = this.workspaces[0]?.id || null;
      }
      const containerStore = useContainerStore();
      containerStore.containers
        .filter((c) => c.workspaceId === id)
        .map((c) => c.id)
        .forEach((cid) => containerStore.removeContainer(cid));
      deleteWorkspaceApi(null, id).catch(() => {});
    },

    /**
     * Upserts a single workspace received over WebSocket without issuing an API call.
     *
     * @param {{ id: string, name: string, icon?: string|null }} ws - Workspace payload from the event stream.
     * @returns {void}
     */
    syncWorkspace(ws) {
      this.addToWorkspace(ws);
    },

    /**
     * Removes a workspace from local state only (no API call), used when handling
     * a workspace deletion WebSocket broadcast.
     *
     * @param {string} id - Workspace UUID to remove locally.
     * @returns {void}
     */
    dropWorkspace(id) {
      this.workspaces = this.workspaces.filter((w) => w.id !== id);
      if (this.activeWorkspaceId === id) {
        this.activeWorkspaceId = this.workspaces[0]?.id || null;
      }
    },

    /**
     * Switches the active workspace selection if a workspace with the given `id` exists.
     *
     * @param {string} id - Workspace UUID to activate.
     * @returns {void}
     * @example
     * ```js
     * wsStore.setActiveWorkspace("ws-2");
     * ```
     */
    setActiveWorkspace(id) {
      if (this.workspaces.some((w) => w.id === id)) {
        this.activeWorkspaceId = id;
      }
    },
  },
});
