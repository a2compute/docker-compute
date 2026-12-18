/**
 * Auth store — manages account authentication, profile state, and per-account / per-PC
 * authorization checks across the Vue dashboard.
 */

import { defineStore } from "pinia";
import {
  fetchAuthStatusApi,
  fetchWhoamiApi,
  getBrowserSessionToken,
  loginAccountApi,
  logoutAccountApi,
  registerAccountApi,
  setBrowserSessionToken,
  updateProfileApi,
  updateUserAvatarApi,
} from "../helpers/fleetApi.js";
import { resolveAvatarUrl } from "../helpers/utils.js";
import { disconnect as wsDisconnect, reconnect as wsReconnect } from "../helpers/wsClient.js";
import { useWorkspaceStore } from "./useWorkspaceStore.js";
import { useContainerStore } from "./useContainerStore.js";
import { useNotificationStore } from "./useNotificationStore.js";

/**
 * Pinia authentication store factory managing account login/registration,
 * current principal and profile state, and per-PC RBAC permission checks.
 *
 * @returns {object} Reactive Pinia auth store instance.
 * @example
 * ```js
 * const authStore = useAuthStore();
 * await authStore.refresh();
 * if (authStore.hasPermission(agent, "vnc:connect")) {
 *   // open desktop session
 * }
 * ```
 */
export const useAuthStore = defineStore("auth", {
  /**
   * Initializes reactive authentication, principal, and profile state.
   *
   * @returns {{ loaded: boolean, authenticated: boolean, authRequired: boolean, accountsExist: boolean, principal: object|null, user: object|null, hasSessionToken: boolean }} Initial auth store state.
   */
  state: () => ({
    loaded: false,
    authenticated: false,
    authRequired: true,
    accountsExist: false,
    principal: null, // { id, name, kind, isSystemOwner, hasAccount, uid, displayName, email }
    user: null, // PublicUserProfile | null
    hasSessionToken: Boolean(getBrowserSessionToken()),
  }),

  getters: {
    /**
     * Returns `true` if the signed-in caller can create and manage their own workspaces, PCs, and shared folders.
     *
     * @param {object} state - Pinia auth store state.
     * @returns {boolean} `true` for system owners and full account holders.
     */
    canManageFleet: (state) =>
      Boolean(state.principal && (state.principal.isSystemOwner || state.principal.hasAccount)),

    /**
     * Alias kept for UI gates distinguishing fleet account holders from invite-only collaborators.
     *
     * @param {object} state - Pinia auth store state.
     * @returns {boolean} `true` if the user holds fleet ownership capabilities.
     */
    isOwner: (state) => {
      if (!state.loaded) return !state.hasSessionToken;
      return Boolean(state.principal && (state.principal.isSystemOwner || state.principal.hasAccount));
    },

    /**
     * Indicates whether the current principal is backed by a registered user account and profile.
     *
     * @param {object} state - Pinia auth store state.
     * @returns {boolean} `true` when both `principal.hasAccount` and `user` are present.
     */
    hasAccount: (state) => Boolean(state.principal?.hasAccount && state.user),

    /**
     * Indicates whether the current principal has system-owner privileges.
     *
     * @param {object} state - Pinia auth store state.
     * @returns {boolean} `true` if `principal.isSystemOwner` is truthy.
     */
    isSystemOwner: (state) => Boolean(state.principal?.isSystemOwner),

    /**
     * Resolves the best display label for the currently signed-in user or principal.
     *
     * @param {object} state - Pinia auth store state.
     * @returns {string} Display name, principal name, or `"Account"` fallback.
     */
    principalName: (state) =>
      state.user?.displayName || state.principal?.displayName || state.principal?.name || "Account",

    /**
     * Resolves the username handle for the currently signed-in user or principal.
     *
     * @param {object} state - Pinia auth store state.
     * @returns {string} Username string, or empty string if unavailable.
     */
    username: (state) => state.user?.username || state.principal?.name || "",

    /**
     * Resolves the browser-loadable avatar image URL for the authenticated user.
     *
     * @param {object} state - Pinia auth store state.
     * @returns {string|null} Fully resolved avatar URL, or `null` when no avatar is set.
     */
    avatarUrl: (state) => resolveAvatarUrl(state.user?.avatarUrl || null),
  },

  actions: {
    /**
     * Clears cached tenant stores (workspaces, containers, notifications) and their
     * `localStorage` keys when switching accounts or signing out.
     *
     * @returns {void}
     */
    resetTenantCaches() {
      const wsStore = useWorkspaceStore();
      const containerStore = useContainerStore();
      const notificationStore = useNotificationStore();
      wsStore.workspaces = [];
      wsStore.activeWorkspaceId = null;
      containerStore.containers = [];
      notificationStore.reset();
      localStorage.removeItem("workspace");
      localStorage.removeItem("container");
    },

    /**
     * Fetches fresh workspaces, containers, and notifications in parallel for the current account.
     *
     * @returns {Promise<void>} Resolves once all tenant stores have synchronized from the backend.
     */
    async syncTenantData() {
      const wsStore = useWorkspaceStore();
      const containerStore = useContainerStore();
      const notificationStore = useNotificationStore();
      await Promise.all([
        wsStore.fetchFromApi(),
        containerStore.fetchFromApi(),
        notificationStore.fetchNotifications(),
      ]);
    },

    /**
     * Resolves `/api/auth/status` and `/api/auth/whoami` from the backend.
     * Clears invalid tokens automatically so the user lands cleanly on `/login`.
     *
     * @returns {Promise<void>} Resolves once authentication state is populated and `loaded` is `true`.
     * @example
     * ```js
     * await authStore.refresh();
     * ```
     */
    async refresh() {
      this.hasSessionToken = Boolean(getBrowserSessionToken());
      try {
        const status = await fetchAuthStatusApi(null);
        this.authRequired = Boolean(status.authRequired);
        this.accountsExist = Boolean(status.accountsExist);
      } catch {
        this.authRequired = true;
      }

      if (this.authRequired && !this.hasSessionToken) {
        this.authenticated = false;
        this.principal = null;
        this.user = null;
        this.loaded = true;
        return;
      }

      try {
        const res = await fetchWhoamiApi(null);
        this.principal = res.principal || null;
        this.user = res.user || null;
        this.authenticated = Boolean(this.principal);
      } catch {
        setBrowserSessionToken(null);
        this.hasSessionToken = false;
        this.principal = null;
        this.user = null;
        this.authenticated = false;
      } finally {
        this.loaded = true;
      }
    },

    /**
     * Signs into an existing account, stores the session token, refreshes tenant data,
     * and reconnects the WebSocket stream.
     *
     * @param {object} payload - Login credentials (`username` and `password`).
     * @returns {Promise<object>} Login API response payload.
     * @example
     * ```js
     * await authStore.login({ username: "alice", password: "secret" });
     * ```
     */
    async login(payload) {
      const res = await loginAccountApi(null, payload);
      setBrowserSessionToken(res.sessionKey);
      this.resetTenantCaches();
      await this.refresh();
      await this.syncTenantData();
      wsReconnect();
      return res;
    },

    /**
     * Registers a new account, persists the returned session token, loads tenant data,
     * and reconnects the WebSocket stream.
     *
     * @param {object} payload - Account registration fields (`username`, `password`, `displayName`, `email`).
     * @returns {Promise<object>} Registration API response payload.
     * @example
     * ```js
     * await authStore.register({ username: "alice", password: "secret", displayName: "Alice" });
     * ```
     */
    async register(payload) {
      const res = await registerAccountApi(null, payload);
      setBrowserSessionToken(res.sessionKey);
      this.resetTenantCaches();
      await this.refresh();
      await this.syncTenantData();
      wsReconnect();
      return res;
    },

    /**
     * Updates the signed-in user's profile fields and mirrors changes into `user` and `principal`.
     *
     * @param {object} payload - Partial profile update fields (e.g. `displayName`, `email`).
     * @returns {Promise<object>} Updated public user profile object.
     */
    async updateProfile(payload) {
      const res = await updateProfileApi(null, payload);
      this.user = res.user;
      if (this.principal) {
        this.principal = {
          ...this.principal,
          displayName: res.user.displayName,
          email: res.user.email,
        };
      }
      return res.user;
    },

    /**
     * Updates the authenticated user's avatar image and syncs `user` state.
     *
     * @param {string|null} img - Base64-encoded image data URL, or `null` to clear the avatar.
     * @returns {Promise<object>} Updated public user profile object.
     */
    async updateAvatar(img) {
      const res = await updateUserAvatarApi(null, img);
      this.user = res.user;
      return res.user;
    },

    /**
     * Signs out the current user, revokes the backend session, clears cached tenant data,
     * and disconnects the WebSocket event stream.
     *
     * @returns {Promise<void>} Resolves once local state and WebSocket connection are torn down.
     * @example
     * ```js
     * await authStore.logout();
     * ```
     */
    async logout() {
      await logoutAccountApi(null).catch(() => {});
      setBrowserSessionToken(null);
      this.hasSessionToken = false;
      this.authenticated = false;
      this.principal = null;
      this.user = null;
      this.resetTenantCaches();
      wsDisconnect();
    },

    /**
     * Returns `true` if the signed-in caller directly owns the specified PC or is the system owner.
     *
     * @param {object|null|undefined} agent - Agent-shaped container object to check ownership against.
     * @returns {boolean} `true` when the caller owns the container.
     */
    isOwnerOf(agent) {
      if (!this.principal) return false;
      if (this.principal.isSystemOwner) return true;
      if (!agent) return false;
      return Boolean(
        agent.isOwner ||
          (this.principal.uid && agent.uid && agent.uid === this.principal.uid) ||
          (agent.ownerPrincipalId && agent.ownerPrincipalId === this.principal.id),
      );
    },

    /**
     * Evaluates whether the caller holds a specific permission scope on a PC
     * (direct ownership implies all PC permissions).
     *
     * @param {object|null|undefined} agent - Agent-shaped container object.
     * @param {string} scope - Permission scope string (e.g. `"vnc:connect"`, `"terminal:exec"`).
     * @returns {boolean} `true` if the caller is permitted to perform the scoped action.
     * @example
     * ```js
     * const canReboot = authStore.hasPermission(agent, "pc:lifecycle");
     * ```
     */
    hasPermission(agent, scope) {
      if (this.isOwnerOf(agent)) return true;
      if (!agent || !Array.isArray(agent.myPermissions)) return false;
      return agent.myPermissions.includes(scope);
    },

    /**
     * Alias kept for `InviteAcceptView` sign-out and return-to-owner-session flow.
     *
     * @returns {Promise<void>} Resolves once the collaborator session is logged out.
     */
    async switchToOwnerSession() {
      await this.logout();
    },
  },
});
