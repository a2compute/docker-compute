import { defineStore } from "pinia";
import {
  fetchNetworks,
  createNetwork,
  deleteNetwork,
  connectContainer,
  disconnectContainer,
} from "../helpers/networkApi.js";

/**
 * Pinia network store factory managing Docker networks and container attachments.
 *
 * @returns {object} Reactive Pinia network store instance.
 * @example
 * ```js
 * const networkStore = useNetworkStore();
 * await networkStore.fetch();
 * await networkStore.create("agent-mesh");
 * ```
 */
export const useNetworkStore = defineStore("network", {
  /**
   * Initializes reactive Docker network list, loading flag, and error message state.
   *
   * @returns {{ networks: Array<object>, loading: boolean, error: string|null }} Initial network store state.
   */
  state: () => ({
    networks: [],
    loading: false,
    error: null,
  }),

  actions: {
    /**
     * Fetches the current list of Docker networks from the backend API.
     *
     * @returns {Promise<void>} Resolves once `networks`, `loading`, and `error` state are updated.
     * @example
     * ```js
     * await networkStore.fetch();
     * ```
     */
    async fetch() {
      this.loading = true;
      this.error = null;
      try {
        this.networks = await fetchNetworks();
      } catch (e) {
        this.error = e.message;
      } finally {
        this.loading = false;
      }
    },

    /**
     * Creates a new Docker network and refreshes the store's network list.
     *
     * @param {string} name - Unique name for the new Docker network.
     * @param {string} [driver="bridge"] - Docker network driver to use.
     * @returns {Promise<void>} Resolves after the network is created and the store reloads.
     * @example
     * ```js
     * await networkStore.create("isolated-net", "bridge");
     * ```
     */
    async create(name, driver = "bridge") {
      await createNetwork(name, driver);
      await this.fetch();
    },

    /**
     * Deletes a Docker network by name and refreshes the store's network list.
     *
     * @param {string} name - Name of the Docker network to remove.
     * @returns {Promise<void>} Resolves after deletion and refresh complete.
     */
    async remove(name) {
      await deleteNetwork(name);
      await this.fetch();
    },

    /**
     * Connects a container to a Docker network and refreshes the store's network list.
     *
     * @param {string} networkName - Target Docker network name.
     * @param {string} containerName - Name or ID of the container to connect.
     * @returns {Promise<void>} Resolves after attachment and refresh complete.
     */
    async connect(networkName, containerName) {
      await connectContainer(networkName, containerName);
      await this.fetch();
    },

    /**
     * Disconnects a container from a Docker network and refreshes the store's network list.
     *
     * @param {string} networkName - Target Docker network name.
     * @param {string} containerName - Name or ID of the container to disconnect.
     * @returns {Promise<void>} Resolves after detachment and refresh complete.
     */
    async disconnect(networkName, containerName) {
      await disconnectContainer(networkName, containerName);
      await this.fetch();
    },
  },
});
