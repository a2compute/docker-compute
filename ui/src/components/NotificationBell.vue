<template>
  <div class="notif-wrap" ref="wrapRef">
    <button
      class="notif-bell-btn"
      :class="{ 'has-unread': notificationStore.hasAttention, active: open }"
      @click.stop="toggleOpen"
      title="Notifications"
      aria-label="Notifications"
    >
      <HugeiconsIcon
        :icon="notificationStore.hasAttention ? BellDotIcon : BellIcon"
        :size="16"
      />
      <span v-if="badgeText" class="notif-badge" :class="{ 'is-pending-only': notificationStore.unreadCount === 0 }">
        {{ badgeText }}
      </span>
    </button>

    <div v-if="open" class="notif-backdrop" @click="open = false" />

    <Transition name="dropdown-fade">
      <div v-if="open" class="notif-inbox" @click.stop>
        <div class="notif-inbox-head">
          <div class="notif-head-left">
            <span class="notif-head-title">Notifications</span>
            <span v-if="notificationStore.pendingCount > 0" class="notif-pending-pill">
              {{ notificationStore.pendingCount }} pending
            </span>
          </div>
          <div class="notif-head-actions">
            <button
              v-if="notificationStore.unreadCount > 0"
              class="ui-pill-btn xs ghost"
              @click="notificationStore.markAllRead()"
            >
              Mark all read
            </button>
            <button
              class="ui-circle-btn sm"
              @click="notificationStore.fetchNotifications()"
              :disabled="notificationStore.loading"
              title="Refresh notifications"
              aria-label="Refresh notifications"
            >
              <HugeiconsIcon
                :icon="Refresh01Icon"
                :size="13"
                :class="{ spinning: notificationStore.loading }"
              />
            </button>
          </div>
        </div>

        <div class="notif-list">
          <div
            v-if="notificationStore.loading && notificationStore.notifications.length === 0"
            class="notif-empty"
          >
            Loading notifications…
          </div>

          <div
            v-else-if="notificationStore.notifications.length === 0"
            class="notif-empty"
          >
            <HugeiconsIcon :icon="BellIcon" :size="22" color="#3f3f46" />
            <span>No notifications yet</span>
          </div>

          <div
            v-for="n in visibleNotifications"
            :key="n.id"
            class="notif-item"
            :class="{ unread: !n.readAt }"
            @click="onItemClick(n)"
          >
            <div class="notif-avatar-slot">
              <NotificationAvatar :notification="n" :size="32" />
              <span v-if="!n.readAt" class="notif-unread-dot" />
            </div>
            <div class="notif-item-body">
              <div class="notif-item-top">
                <span class="notif-item-title">{{ n.title }}</span>
                <span class="notif-item-time">{{ formatRelative(n.createdAt) }}</span>
              </div>

              <p class="notif-item-msg">{{ n.message }}</p>

              <div v-if="n.type === 'pc_invite'" class="notif-invite-meta">
                <span v-if="n.containerName" class="notif-meta-pc">
                  {{ n.containerName }}
                </span>
                <span v-if="n.role" class="notif-meta-role">{{ n.role }}</span>
                <span
                  v-for="p in (n.permissions || []).slice(0, 3)"
                  :key="p"
                  class="notif-meta-perm"
                >
                  {{ p }}
                </span>
                <span
                  v-if="(n.permissions || []).length > 3"
                  class="notif-meta-more"
                >
                  +{{ n.permissions.length - 3 }}
                </span>
              </div>

              <div v-if="n.type === 'pc_invite'" class="notif-invite-actions">
                <template v-if="n.status === 'pending'">
                  <button
                    class="ui-pill-btn xs primary"
                    :disabled="Boolean(notificationStore.busyIds[n.id])"
                    @click.stop="handleAccept(n)"
                  >
                    <HugeiconsIcon :icon="CheckIcon" :size="11" />
                    <span>{{ notificationStore.busyIds[n.id] ? "Accepting…" : "Accept" }}</span>
                  </button>
                  <button
                    class="ui-pill-btn xs danger"
                    :disabled="Boolean(notificationStore.busyIds[n.id])"
                    @click.stop="handleReject(n)"
                  >
                    <HugeiconsIcon :icon="Cancel01Icon" :size="11" />
                    <span>Reject</span>
                  </button>
                </template>
                <template v-else-if="n.status === 'accepted'">
                  <span class="notif-status-pill accepted">Accepted</span>
                  <button
                    class="ui-pill-btn xs"
                    @click.stop="openCollab()"
                  >
                    View in Collab →
                  </button>
                </template>
                <span v-else-if="n.status === 'rejected'" class="notif-status-pill rejected">
                  Rejected
                </span>
                <span v-else-if="n.status === 'cancelled'" class="notif-status-pill cancelled">
                  Cancelled
                </span>
              </div>
            </div>
          </div>
        </div>

        <div class="notif-inbox-foot">
          <button
            type="button"
            class="ui-pill-btn sm full ghost"
            @click="openAllNotifications()"
          >
            <span>
              {{
                hiddenCount > 0
                  ? `View all notifications (${hiddenCount} more)`
                  : "View all notifications"
              }}
            </span>
            <HugeiconsIcon :icon="ArrowRight01Icon" :size="13" />
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { ref, computed } from "vue";
import { useRouter } from "vue-router";
import { useNotificationStore } from "../stores/useNotificationStore.js";
import NotificationAvatar from "./NotificationAvatar.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  ArrowRight01Icon,
  BellIcon,
  BellDotIcon,
  CheckIcon,
  Cancel01Icon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons";

const router = useRouter();
const notificationStore = useNotificationStore();

const MAX_PREVIEW = 5;
const open = ref(false);
const wrapRef = ref(null);

const visibleNotifications = computed(() =>
  notificationStore.notifications.slice(0, MAX_PREVIEW),
);

const hiddenCount = computed(() =>
  Math.max(0, notificationStore.notifications.length - MAX_PREVIEW),
);

const badgeText = computed(() => {
  const count =
    notificationStore.unreadCount > 0
      ? notificationStore.unreadCount
      : notificationStore.pendingCount;
  if (!count) return "";
  return count > 99 ? "99+" : String(count);
});

function toggleOpen() {
  open.value = !open.value;
  if (open.value && !notificationStore.loaded) {
    notificationStore.fetchNotifications();
  }
}

function onItemClick(n) {
  if (!n.readAt) {
    notificationStore.markRead(n.id);
  }
  open.value = false;
  router.push({ path: "/notifications", query: { id: n.id } });
}

function openAllNotifications() {
  open.value = false;
  router.push("/notifications");
}

async function handleAccept(n) {
  await notificationStore.acceptInvite(n.id).catch(() => {});
}

async function handleReject(n) {
  await notificationStore.rejectInvite(n.id).catch(() => {});
}

function openCollab() {
  open.value = false;
  router.push("/collab");
}

function formatRelative(iso) {
  if (!iso) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
</script>

<style scoped>
.notif-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.notif-bell-btn {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.09);
  color: #a1a1aa;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.notif-bell-btn:hover,
.notif-bell-btn.active {
  background: rgba(255, 255, 255, 0.1);
  color: #f4f4f5;
  border-color: rgba(255, 255, 255, 0.18);
}

.notif-bell-btn.has-unread {
  color: #f4f4f5;
}

.notif-badge {
  position: absolute;
  top: -3px;
  right: -3px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 9999px;
  background: #ef4444;
  color: #ffffff;
  font-size: 9.5px;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
  border: 1.5px solid #0a0a0b;
  box-sizing: border-box;
}

.notif-badge.is-pending-only {
  background: #f4f4f5;
  color: #09090b;
}

.notif-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
}

.notif-inbox {
  position: absolute;
  top: 40px;
  right: 0;
  width: 368px;
  max-width: calc(100vw - 24px);
  background: #111113;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.76);
  z-index: 120;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  font-family: var(--font-sans);
}

.notif-inbox-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  background: #0c0c0e;
}

.notif-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.notif-head-title {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

.notif-pending-pill {
  font-size: 10.5px;
  font-weight: 500;
  padding: 2px 8px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #e4e4e7;
}

.notif-head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.notif-text-btn {
  background: transparent;
  border: none;
  color: #818cf8;
  font-size: 11px;
  cursor: pointer;
  padding: 3px 6px;
  border-radius: 5px;
}
.notif-text-btn:hover {
  background: rgba(99, 102, 241, 0.12);
}

.notif-icon-btn {
  background: transparent;
  border: 1px solid #27272a;
  color: #a1a1aa;
  width: 24px;
  height: 24px;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.notif-icon-btn:hover:not(:disabled) {
  color: #ededed;
  border-color: #3f3f46;
}

.notif-list {
  max-height: 400px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.notif-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 32px 16px;
  color: var(--text-body);
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
}

.notif-item {
  position: relative;
  display: flex;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  cursor: pointer;
  transition: background 0.15s;
}
.notif-item:last-child {
  border-bottom: none;
}
.notif-item:hover {
  background: rgba(255, 255, 255, 0.04);
}
.notif-item.unread {
  background: rgba(255, 255, 255, 0.03);
}

.notif-avatar-slot {
  position: relative;
  flex-shrink: 0;
  height: 32px;
  margin-top: 1px;
}

.notif-unread-dot {
  position: absolute;
  top: -1px;
  right: -1px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f4f4f5;
  border: 1.5px solid #111113;
}

.notif-item-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.notif-item-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.notif-item-title {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: 600;
  color: var(--text-heading);
}

.notif-item-time {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}

.notif-item-msg {
  margin: 0;
  font-size: var(--text-size-sm);
  color: var(--text-body);
  line-height: var(--text-leading-sm);
}

.notif-invite-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
}

.notif-meta-pc {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--text-heading);
  background: #1c1c21;
  border: 1px solid #27272a;
  border-radius: 4px;
  padding: 1px 6px;
}

.notif-meta-role {
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  color: #818cf8;
  background: rgba(99, 102, 241, 0.14);
  border-radius: 4px;
  padding: 1px 6px;
}

.notif-meta-perm {
  font-size: 10.5px;
  font-family: var(--font-ui);
  color: var(--text-body);
  background: #0e0e10;
  border: 1px solid #27272a;
  border-radius: 4px;
  padding: 1px 5px;
}

.notif-meta-more {
  font-size: 10px;
  color: #71717a;
}

.notif-invite-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}

.notif-accept-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #6366f1;
  border: 1px solid #6366f1;
  color: #ffffff;
  font-size: 11px;
  font-weight: 500;
  padding: 4px 10px;
  border-radius: 5px;
  cursor: pointer;
}
.notif-accept-btn:hover:not(:disabled) {
  background: #4f46e5;
}
.notif-accept-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.notif-reject-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #18181b;
  border: 1px solid #27272a;
  color: var(--text-body);
  font-size: 11.5px;
  padding: 4px 10px;
  border-radius: 5px;
  cursor: pointer;
}
.notif-reject-btn:hover:not(:disabled) {
  border-color: #ef4444;
  color: #f87171;
  background: rgba(239, 68, 68, 0.08);
}
.notif-reject-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.notif-status-pill {
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  padding: 2px 7px;
  border-radius: 4px;
}
.notif-status-pill.accepted {
  background: rgba(34, 197, 94, 0.14);
  color: #4ade80;
}
.notif-status-pill.rejected {
  background: rgba(239, 68, 68, 0.12);
  color: #f87171;
}
.notif-status-pill.cancelled {
  background: #18181b;
  color: #71717a;
}

.notif-open-collab-btn {
  background: transparent;
  border: none;
  color: #818cf8;
  font-size: 11px;
  cursor: pointer;
  padding: 2px 4px;
}
.notif-open-collab-btn:hover {
  text-decoration: underline;
}

.notif-inbox-foot {
  border-top: 1px solid rgba(255, 255, 255, 0.07);
  background: #0c0c0e;
  padding: 7px 10px;
}

.notif-view-more-btn {
  width: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: transparent;
  border: none;
  border-radius: 7px;
  color: #a5b4fc;
  font-size: 12px;
  font-weight: 500;
  padding: 7px 10px;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.notif-view-more-btn:hover {
  background: rgba(99, 102, 241, 0.12);
  color: #e0e7ff;
}

.spinning {
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
