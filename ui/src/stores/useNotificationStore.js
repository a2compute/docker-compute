/**
 * Notification store — manages the user's real-time notification inbox,
 * WebSocket push updates, and PC invite accept/reject actions.
 */

import { defineStore } from "pinia";
import {
  acceptNotificationInviteApi,
  fetchNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  rejectNotificationInviteApi,
} from "../helpers/fleetApi.js";
import { notify } from "../helpers/notify.js";
import { useContainerStore } from "./useContainerStore.js";
import { useToastStore } from "./useToastStore.js";

/**
 * Pinia notification store factory managing the user's real-time inbox,
 * WebSocket push notifications, and PC invite accept/decline workflows.
 *
 * @returns {object} Reactive Pinia notification store instance.
 * @example
 * ```js
 * const notificationStore = useNotificationStore();
 * await notificationStore.fetchNotifications();
 * console.log(notificationStore.unreadCount);
 * ```
 */
export const useNotificationStore = defineStore("notification", {
  /**
   * Initializes reactive notification inbox, load status flags, and per-item busy map.
   *
   * @returns {{ notifications: Array<object>, loading: boolean, loaded: boolean, busyIds: Record<string, boolean> }} Initial notification store state.
   */
  state: () => ({
    /** @type {Array<object>} */
    notifications: [],
    loading: false,
    loaded: false,
    /** @type {Record<string, boolean>} */
    busyIds: {},
  }),

  getters: {
    /**
     * Counts notifications that have not yet been marked as read.
     *
     * @param {object} state - Pinia notification store state.
     * @returns {number} Number of unread notifications.
     */
    unreadCount: (state) => state.notifications.filter((n) => !n.readAt).length,

    /**
     * Returns all pending PC collaboration invitation notifications.
     *
     * @param {object} state - Pinia notification store state.
     * @returns {Array<object>} Array of pending `pc_invite` notification records.
     */
    pendingInvites: (state) =>
      state.notifications.filter(
        (n) => n.type === "pc_invite" && n.status === "pending",
      ),

    /**
     * Counts pending PC collaboration invitations requiring user action.
     *
     * @returns {number} Number of pending invitations.
     */
    pendingCount() {
      return this.pendingInvites.length;
    },

    /**
     * Indicates whether the notification bell should display an attention badge.
     *
     * @returns {boolean} `true` when there is at least one unread notification or pending invitation.
     */
    hasAttention() {
      return this.unreadCount > 0 || this.pendingCount > 0;
    },
  },

  actions: {
    /**
     * Resets the notification store back to its empty initial state.
     *
     * @returns {void}
     */
    reset() {
      this.notifications = [];
      this.loading = false;
      this.loaded = false;
      this.busyIds = {};
    },

    /**
     * Loads the user's notifications from the backend API.
     *
     * @returns {Promise<void>} Resolves once `notifications`, `loaded`, and `loading` are updated.
     * @example
     * ```js
     * await notificationStore.fetchNotifications();
     * ```
     */
    async fetchNotifications() {
      this.loading = true;
      try {
        const res = await fetchNotificationsApi(null);
        this.notifications = Array.isArray(res.notifications)
          ? res.notifications
          : [];
        this.loaded = true;
      } catch (err) {
        console.warn("[notificationStore] fetch error:", err.message);
      } finally {
        this.loading = false;
      }
    },

    /**
     * Inserts or merges a notification record into the local inbox list.
     *
     * @param {object} notif - Notification object containing an `id` property.
     * @param {object} [opts={}] - Insertion placement options.
     * @param {boolean} [opts.toTop=true] - When `true`, prepends new notifications to the top of the list.
     * @returns {void}
     */
    upsertNotification(notif, { toTop = true } = {}) {
      if (!notif?.id) return;
      const idx = this.notifications.findIndex((n) => n.id === notif.id);
      if (idx !== -1) {
        this.notifications[idx] = { ...this.notifications[idx], ...notif };
      } else if (toTop) {
        this.notifications.unshift(notif);
      } else {
        this.notifications.push(notif);
      }
    },

    /**
     * Handles a newly created notification pushed over WebSocket, displaying
     * an in-app toast and browser OS notification if not already seen.
     *
     * @param {object} notif - Incoming notification payload from the WebSocket event stream.
     * @returns {void}
     */
    handleWsCreated(notif) {
      if (!notif?.id) return;
      const alreadyExists = this.notifications.some((n) => n.id === notif.id);
      this.upsertNotification(notif, { toTop: true });
      if (!alreadyExists) {
        const toastStore = useToastStore();
        toastStore.add({
          id: `toast-notif-${notif.id}`,
          title: notif.title || "New notification",
          subtitle: notif.message || null,
          type: notif.type === "pc_invite" ? "info" : "success",
          duration: 5000,
        });
        notify(notif.title || "Notification", notif.message || "");
      }
    },

    /**
     * Applies a partial notification update received over WebSocket, or triggers
     * a full inbox refresh if the notification is not yet present locally.
     *
     * @param {object} partial - Partial notification update payload containing `id`.
     * @returns {void}
     */
    handleWsUpdated(partial) {
      if (!partial?.id) return;
      const idx = this.notifications.findIndex((n) => n.id === partial.id);
      if (idx !== -1) {
        this.notifications[idx] = { ...this.notifications[idx], ...partial };
      } else {
        this.fetchNotifications();
      }
    },

    /**
     * Optimistically marks a notification as read and syncs the change to the backend.
     *
     * @param {string} id - Unique identifier of the notification to mark read.
     * @returns {Promise<void>} Resolves once the backend sync completes or is ignored on error.
     */
    async markRead(id) {
      const target = this.notifications.find((n) => n.id === id);
      if (!target || target.readAt) return;
      target.readAt = new Date().toISOString();
      try {
        const res = await markNotificationReadApi(null, id);
        if (res.notification)
          this.upsertNotification(res.notification, { toTop: false });
      } catch {
        // ignore transient read sync error
      }
    },

    /**
     * Optimistically marks all unread notifications as read and syncs with the backend.
     *
     * @returns {Promise<void>} Resolves once the bulk read API request finishes.
     */
    async markAllRead() {
      const now = new Date().toISOString();
      for (const n of this.notifications) {
        if (!n.readAt) n.readAt = now;
      }
      try {
        await markAllNotificationsReadApi(null);
      } catch (err) {
        console.warn("[notificationStore] markAllRead error:", err.message);
      }
    },

    /**
     * Accepts a pending PC invitation notification, refreshes the container store
     * so the shared PC appears immediately, and displays toast feedback.
     *
     * @param {string} id - Unique identifier of the invitation notification.
     * @returns {Promise<object|null>} API response payload, or `null` if an action for this ID is already in flight.
     * @example
     * ```js
     * await notificationStore.acceptInvite("notif-42");
     * ```
     */
    async acceptInvite(id) {
      if (this.busyIds[id]) return null;
      this.busyIds[id] = true;
      const toastStore = useToastStore();
      try {
        const res = await acceptNotificationInviteApi(null, id);
        if (res.notification) {
          this.upsertNotification(res.notification, { toTop: false });
        }
        const containerStore = useContainerStore();
        await containerStore.fetchFromApi();
        toastStore.add({
          id: `toast-inv-acc-${id}`,
          title: res.message || "Invitation accepted",
          subtitle: "PC added to your Collab menu",
          type: "success",
          duration: 3500,
        });
        return res;
      } catch (err) {
        toastStore.add({
          id: `toast-inv-acc-err-${id}`,
          title: "Failed to accept invite",
          subtitle: err.message,
          type: "error",
          duration: 4000,
        });
        throw err;
      } finally {
        delete this.busyIds[id];
      }
    },

    /**
     * Declines a pending PC invitation notification and displays toast feedback.
     *
     * @param {string} id - Unique identifier of the invitation notification.
     * @returns {Promise<object|null>} API response payload, or `null` if an action for this ID is already in flight.
     * @example
     * ```js
     * await notificationStore.rejectInvite("notif-42");
     * ```
     */
    async rejectInvite(id) {
      if (this.busyIds[id]) return null;
      this.busyIds[id] = true;
      const toastStore = useToastStore();
      try {
        const res = await rejectNotificationInviteApi(null, id);
        if (res.notification) {
          this.upsertNotification(res.notification, { toTop: false });
        }
        toastStore.add({
          id: `toast-inv-rej-${id}`,
          title: res.message || "Invitation declined",
          type: "info",
          duration: 3000,
        });
        return res;
      } catch (err) {
        toastStore.add({
          id: `toast-inv-rej-err-${id}`,
          title: "Failed to decline invite",
          subtitle: err.message,
          type: "error",
          duration: 4000,
        });
        throw err;
      } finally {
        delete this.busyIds[id];
      }
    },
  },
});
