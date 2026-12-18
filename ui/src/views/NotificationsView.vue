<!--
  Email-style two-pane Notification Inbox (`/notifications`).
  Left pane lists all notifications with search & filters; right pane displays
  full sender details, message body, permissions metadata, and invite actions.
-->
<template>
  <div
    class="inbox-page"
    :class="{ 'sidebar-collapsed': isSidebarCollapsed }"
  >
    <FleetTopBar
      title="Notifications"
      :count="notificationStore.notifications.length"
      @toggle-sidebar="isSidebarCollapsed = !isSidebarCollapsed"
      @open-create-ws="showAddWsModal = true"
      @open-ws-settings="openWsSettings()"
    />

    <!-- Main Body: FleetSidebar + Two-Pane Split Inbox -->
    <div class="inbox-body">
      <FleetSidebar
        v-model:collapsed="isSidebarCollapsed"
        @new-computer="showAddModal = true"
        @open-ws-settings="openWsSettings()"
        @open-ws-settings-tab="openWsSettingsTab"
      />

      <!-- Two-Pane Split Body -->
      <div class="inbox-split">
      <!-- Left Pane: All Notifications List -->
      <aside class="inbox-list-pane" :class="{ 'mobile-hidden': mobileDetailOpen }">
        <div class="inbox-list-controls">
          <div class="inbox-list-head">
            <div class="inbox-list-head-left">
              <span class="inbox-list-title">Inbox</span>
              <span v-if="notificationStore.unreadCount > 0" class="inbox-unread-pill">
                {{ notificationStore.unreadCount }} unread
              </span>
            </div>
            <div class="inbox-list-head-actions">
              <button
                v-if="notificationStore.unreadCount > 0"
                type="button"
                class="ui-pill-btn xs"
                @click="notificationStore.markAllRead()"
                title="Mark all as read"
              >
                <HugeiconsIcon :icon="CheckIcon" :size="11" />
                <span>Mark all read</span>
              </button>
              <button
                type="button"
                class="ui-circle-btn sm"
                :disabled="notificationStore.loading"
                @click="notificationStore.fetchNotifications()"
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

          <div class="inbox-search-wrap">
            <HugeiconsIcon :icon="Search01Icon" :size="14" class="inbox-search-icon" />
            <input
              v-model="searchQuery"
              type="text"
              class="inbox-search-input"
              placeholder="Search notifications, senders, PCs…"
            />
          </div>

          <div class="inbox-filters">
            <button
              v-for="tab in FILTER_TABS"
              :key="tab.id"
              type="button"
              class="inbox-filter-pill"
              :class="{ active: activeFilter === tab.id }"
              @click="activeFilter = tab.id"
            >
              <span>{{ tab.label }}</span>
              <span v-if="filterCounts[tab.id] > 0" class="inbox-filter-count">
                {{ filterCounts[tab.id] }}
              </span>
            </button>
          </div>
        </div>

        <div class="inbox-list-scroll">
          <div
            v-if="notificationStore.loading && notificationStore.notifications.length === 0"
            class="inbox-list-empty"
          >
            Loading notifications…
          </div>

          <div v-else-if="filteredNotifications.length === 0" class="inbox-list-empty">
            <HugeiconsIcon :icon="InboxIcon" :size="26" color="#3f3f4c" />
            <span>
              {{
                searchQuery.trim()
                  ? "No notifications match your search."
                  : "No notifications in this view."
              }}
            </span>
          </div>

          <button
            v-for="n in filteredNotifications"
            :key="n.id"
            type="button"
            class="inbox-row"
            :class="{
              selected: selectedId === n.id,
              unread: !n.readAt,
            }"
            @click="selectNotification(n)"
          >
            <div class="inbox-row-avatar">
              <NotificationAvatar :notification="n" :size="36" />
              <span v-if="!n.readAt" class="inbox-row-dot" />
            </div>

            <div class="inbox-row-main">
              <div class="inbox-row-top">
                <span class="inbox-row-sender">{{ senderLabel(n) }}</span>
                <span class="inbox-row-time">{{ formatShortTime(n.createdAt) }}</span>
              </div>

              <div class="inbox-row-subject">{{ n.title }}</div>
              <p class="inbox-row-preview">{{ n.message }}</p>

              <div class="inbox-row-tags">
                <span class="inbox-tag" :class="typeBadgeClass(n)">
                  {{ typeLabel(n) }}
                </span>
                <span
                  v-if="n.type === 'pc_invite'"
                  class="inbox-tag"
                  :class="`status-${n.status}`"
                >
                  {{ n.status }}
                </span>
                <span v-if="n.containerName" class="inbox-tag tag-pc">
                  {{ n.containerName }}
                </span>
              </div>
            </div>
          </button>
        </div>
      </aside>

      <!-- Right Pane: Full Notification Detail (Email Reading Pane) -->
      <section class="inbox-detail-pane" :class="{ 'mobile-open': mobileDetailOpen }">
        <div v-if="!selectedNotification" class="inbox-detail-empty">
          <div class="inbox-empty-circle">
            <HugeiconsIcon :icon="Mail01Icon" :size="28" />
          </div>
          <h2>Select a notification</h2>
          <p>
            Choose a notification from the left list to inspect its full details,
            sender information, and available actions.
          </p>
        </div>

        <article v-else class="inbox-message">
          <!-- Mobile Back to List -->
          <button
            type="button"
            class="ui-pill-btn sm inbox-mobile-back"
            @click="mobileDetailOpen = false"
          >
            <HugeiconsIcon :icon="ArrowLeft01Icon" :size="13" />
            <span>Back to list</span>
          </button>

          <!-- Subject & Badges -->
          <div class="msg-subject-bar">
            <div class="msg-subject-meta">
              <span class="inbox-tag" :class="typeBadgeClass(selectedNotification)">
                {{ typeLabel(selectedNotification) }}
              </span>
              <span
                v-if="selectedNotification.type === 'pc_invite'"
                class="inbox-tag"
                :class="`status-${selectedNotification.status}`"
              >
                {{ selectedNotification.status }}
              </span>
            </div>
            <h1 class="msg-subject">{{ selectedNotification.title }}</h1>
          </div>

          <!-- Sender / Recipient Envelope -->
          <div class="msg-envelope">
            <NotificationAvatar :notification="selectedNotification" :size="44" />

            <div class="msg-envelope-info">
              <div class="msg-sender-line">
                <strong class="msg-sender-name">
                  {{ senderLabel(selectedNotification) }}
                </strong>
                <span
                  v-if="!isSystem(selectedNotification) && selectedNotification.senderUsername"
                  class="msg-sender-handle"
                >
                  @{{ selectedNotification.senderUsername }}
                </span>
                <span
                  v-if="!isSystem(selectedNotification) && selectedNotification.senderEmail"
                  class="msg-sender-email"
                >
                  &lt;{{ selectedNotification.senderEmail }}&gt;
                </span>
                <span v-if="isSystem(selectedNotification)" class="msg-system-pill">
                  Official System
                </span>
              </div>
              <div class="msg-recipient-line">
                <span>To: You</span>
                <span v-if="authStore.username" class="msg-to-handle">
                  (@{{ authStore.username }})
                </span>
              </div>
            </div>

            <div class="msg-timestamp-col">
              <span class="msg-full-date">
                {{ formatFullDate(selectedNotification.createdAt) }}
              </span>
              <span class="msg-rel-date">
                {{ formatRelative(selectedNotification.createdAt) }}
              </span>
            </div>
          </div>

          <!-- Message Body -->
          <div class="msg-body-card">
            <p class="msg-body-text">{{ selectedNotification.message }}</p>
          </div>

          <!-- Structured Resource / Invite Details -->
          <div
            v-if="
              selectedNotification.containerName ||
              selectedNotification.role ||
              (selectedNotification.permissions && selectedNotification.permissions.length > 0)
            "
            class="msg-details-card"
          >
            <div class="msg-details-head">
              <HugeiconsIcon :icon="ComputerIcon" :size="15" class="msg-details-icon" />
              <span>Access &amp; Resource Details</span>
            </div>

            <div class="msg-details-grid">
              <div v-if="selectedNotification.containerName" class="msg-detail-item">
                <span class="msg-detail-label">Computer</span>
                <span class="msg-detail-val mono">
                  {{ selectedNotification.containerName }}
                </span>
              </div>
              <div v-if="selectedNotification.role" class="msg-detail-item">
                <span class="msg-detail-label">Role</span>
                <span class="msg-detail-val msg-role-val">
                  {{ selectedNotification.role }}
                </span>
              </div>
              <div class="msg-detail-item">
                <span class="msg-detail-label">OS User</span>
                <span class="msg-detail-val mono">
                  {{ selectedNotification.osUser || "root" }}
                </span>
              </div>
              <div v-if="selectedNotification.respondedAt" class="msg-detail-item">
                <span class="msg-detail-label">Responded</span>
                <span class="msg-detail-val">
                  {{ formatFullDate(selectedNotification.respondedAt) }}
                </span>
              </div>
            </div>

            <div
              v-if="(selectedNotification.permissions || []).length > 0"
              class="msg-perms-block"
            >
              <span class="msg-detail-label">
                Granted Permissions ({{ selectedNotification.permissions.length }})
              </span>
              <div class="msg-perms-list">
                <span
                  v-for="p in selectedNotification.permissions"
                  :key="p"
                  class="msg-perm-chip"
                >
                  {{ p }}
                </span>
              </div>
            </div>
          </div>

          <!-- Action Panel for PC Invitations -->
          <div
            v-if="selectedNotification.type === 'pc_invite'"
            class="msg-actions-card"
          >
            <template v-if="selectedNotification.status === 'pending'">
              <div class="msg-actions-copy">
                <HugeiconsIcon :icon="Shield01Icon" :size="16" class="msg-actions-icon" />
                <div>
                  <strong>Respond to this invitation</strong>
                  <p>
                    Accepting grants you access to
                    <code>{{ selectedNotification.containerName }}</code> under
                    your Collab menu.
                  </p>
                </div>
              </div>

              <div class="msg-actions-btns">
                <button
                  type="button"
                  class="ui-pill-btn danger"
                  :disabled="Boolean(notificationStore.busyIds[selectedNotification.id])"
                  @click="handleReject(selectedNotification)"
                >
                  <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
                  <span>Decline</span>
                </button>
                <button
                  type="button"
                  class="ui-pill-btn primary"
                  :disabled="Boolean(notificationStore.busyIds[selectedNotification.id])"
                  @click="handleAccept(selectedNotification)"
                >
                  <HugeiconsIcon :icon="CheckIcon" :size="13" />
                  <span>
                    {{
                      notificationStore.busyIds[selectedNotification.id]
                        ? "Accepting…"
                        : "Accept Invitation"
                    }}
                  </span>
                </button>
              </div>
            </template>

            <template v-else-if="selectedNotification.status === 'accepted'">
              <div class="msg-outcome msg-outcome-ok">
                <HugeiconsIcon :icon="CheckmarkCircle01Icon" :size="16" />
                <span>
                  You accepted this invitation. The computer is available in your
                  Collab fleet.
                </span>
              </div>
              <button
                type="button"
                class="ui-pill-btn primary"
                @click="router.push('/collab')"
              >
                <span>Open in Collab</span>
                <HugeiconsIcon :icon="ArrowRight01Icon" :size="13" />
              </button>
            </template>

            <template v-else-if="selectedNotification.status === 'rejected'">
              <div class="msg-outcome msg-outcome-muted">
                <HugeiconsIcon :icon="Cancel01Icon" :size="15" />
                <span>You declined this invitation.</span>
              </div>
            </template>

            <template v-else-if="selectedNotification.status === 'cancelled'">
              <div class="msg-outcome msg-outcome-muted">
                <HugeiconsIcon :icon="Clock01Icon" :size="15" />
                <span>This invitation was cancelled by the sender.</span>
              </div>
            </template>
          </div>
        </article>
      </section>
      </div>
    </div>

    <NewComputerModal
      v-if="authStore.isOwner"
      v-model="showAddModal"
      @batch-start="onBatchStart"
    />
    <CreateWorkspaceModal
      v-if="authStore.isOwner"
      v-model="showAddWsModal"
      @create="onWorkspaceCreated"
    />
    <WorkspaceSettingsModal
      v-if="authStore.isOwner"
      v-model="showWsSettingsModal"
      :initial-tab="wsSettingsTab"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useWorkspaceStore } from "../stores/useWorkspaceStore.js";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useNotificationStore } from "../stores/useNotificationStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useSidebarStore } from "../stores/useSidebarStore.js";
import FleetTopBar from "../components/FleetTopBar.vue";
import FleetSidebar from "../components/FleetSidebar.vue";
import NewComputerModal from "../components/NewComputerModal.vue";
import CreateWorkspaceModal from "../components/CreateWorkspaceModal.vue";
import WorkspaceSettingsModal from "../components/WorkspaceSettingsModal.vue";
import NotificationAvatar from "../components/NotificationAvatar.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  CheckIcon,
  CheckmarkCircle01Icon,
  Clock01Icon,
  ComputerIcon,
  InboxIcon,
  Mail01Icon,
  Refresh01Icon,
  Search01Icon,
  Shield01Icon,
} from "@hugeicons/core-free-icons";

const FILTER_TABS = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "invites", label: "Invites" },
  { id: "system", label: "System" },
];

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const workspaceStore = useWorkspaceStore();
const containerStore = useContainerStore();
const notificationStore = useNotificationStore();
const toastStore = useToastStore();

const { isCollapsed: isSidebarCollapsed } = useSidebarStore();
const showAddModal = ref(false);
const showAddWsModal = ref(false);
const showWsSettingsModal = ref(false);
const wsSettingsTab = ref("workspace");

function openWsSettings(tab = "workspace") {
  wsSettingsTab.value = tab;
  showWsSettingsModal.value = true;
}

function openWsSettingsTab(tab) {
  openWsSettings(tab);
}

function onWorkspaceCreated({ name, icon }) {
  workspaceStore.createWorkspace(name, icon);
}

function onBatchStart({ total, name }) {
  toastStore.add({
    id: "creation-batch",
    title: name ? `Creating "${name}"` : "Creating computers",
    subtitle: `0 / ${total} ready`,
    type: "progress",
    duration: 5000,
  });
}

const searchQuery = ref("");
const activeFilter = ref("all");
const selectedId = ref(String(route.query.id || ""));
const mobileDetailOpen = ref(Boolean(route.query.id));

function isSystem(n) {
  return Boolean(
    n?.isSystem || n?.type === "system" || (!n?.senderUid && !n?.senderPrincipalId),
  );
}

function senderLabel(n) {
  if (isSystem(n)) return "A2Compute";
  return n.senderDisplayName || n.senderName || n.senderUsername || "User";
}

function typeLabel(n) {
  if (isSystem(n)) return "System";
  if (n.type === "pc_invite") return "PC Invite";
  if (n.type === "pc_invite_response") return "Invite Update";
  return "Notification";
}

function typeBadgeClass(n) {
  if (isSystem(n)) return "tag-system";
  if (n.type === "pc_invite") return "tag-invite";
  return "tag-info";
}

const filterCounts = computed(() => {
  const all = notificationStore.notifications;
  return {
    all: all.length,
    unread: all.filter((n) => !n.readAt).length,
    invites: all.filter((n) => n.type === "pc_invite" || n.type === "pc_invite_response").length,
    system: all.filter((n) => isSystem(n)).length,
  };
});

const filteredNotifications = computed(() => {
  let list = notificationStore.notifications;
  if (activeFilter.value === "unread") {
    list = list.filter((n) => !n.readAt);
  } else if (activeFilter.value === "invites") {
    list = list.filter((n) => n.type === "pc_invite" || n.type === "pc_invite_response");
  } else if (activeFilter.value === "system") {
    list = list.filter((n) => isSystem(n));
  }

  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return list;

  return list.filter((n) => {
    const haystack = [
      n.title,
      n.message,
      n.senderName,
      n.senderDisplayName,
      n.senderUsername,
      n.containerName,
      n.role,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
});

const selectedNotification = computed(() => {
  if (!selectedId.value) return null;
  return (
    notificationStore.notifications.find((n) => n.id === selectedId.value) || null
  );
});

function selectNotification(n, { updateUrl = true } = {}) {
  if (!n) return;
  selectedId.value = n.id;
  mobileDetailOpen.value = true;
  if (!n.readAt) {
    notificationStore.markRead(n.id);
  }
  if (updateUrl && route.query.id !== n.id) {
    router.replace({ query: { ...route.query, id: n.id } });
  }
}

function ensureSelection() {
  if (selectedNotification.value) {
    if (!selectedNotification.value.readAt) {
      notificationStore.markRead(selectedNotification.value.id);
    }
    return;
  }
  const first = filteredNotifications.value[0];
  if (first) {
    selectNotification(first, { updateUrl: false });
    mobileDetailOpen.value = false;
  }
}

watch(
  () => route.query.id,
  (val) => {
    const id = String(val || "");
    if (id && id !== selectedId.value) {
      const found = notificationStore.notifications.find((n) => n.id === id);
      if (found) selectNotification(found, { updateUrl: false });
      else selectedId.value = id;
    }
  },
);

watch(filteredNotifications, () => {
  if (!selectedId.value && filteredNotifications.value.length > 0) {
    ensureSelection();
  }
});

function onKeyDown(e) {
  if (
    document.activeElement &&
    ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)
  ) {
    return;
  }
  const list = filteredNotifications.value;
  if (!list.length) return;
  const idx = list.findIndex((n) => n.id === selectedId.value);
  if (e.key === "ArrowDown") {
    e.preventDefault();
    const next = list[Math.min(list.length - 1, idx + 1)] || list[0];
    if (next) selectNotification(next);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    const prev = list[Math.max(0, idx - 1)] || list[0];
    if (prev) selectNotification(prev);
  }
}

async function handleAccept(n) {
  await notificationStore.acceptInvite(n.id).catch(() => {});
}

async function handleReject(n) {
  await notificationStore.rejectInvite(n.id).catch(() => {});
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
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatShortTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diffMs = Date.now() - d.getTime();
  if (diffMs < 86_400_000) return formatRelative(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatFullDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

onMounted(async () => {
  window.addEventListener("keydown", onKeyDown);
  if (containerStore.containers.length === 0) {
    containerStore.fetchFromApi().catch(() => {});
  }
  await notificationStore.fetchNotifications();
  ensureSelection();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeyDown);
});
</script>

<style src="../assets/css/NotificationsView.css" scoped></style>
