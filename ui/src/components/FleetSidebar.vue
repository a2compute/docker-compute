<!--
  Collapsible Obsidian Left Navigation Rail (`FleetSidebar`).
  Defaults to a compact 60px mini rail on page load and draws out smoothly
  to 238px via the header toggle, floating edge handle, or Cmd/Ctrl+B.
-->
<template>
  <aside
    class="fs-sidebar"
    :class="{ collapsed: isCollapsed, expanded: !isCollapsed }"
    aria-label="Primary navigation"
  >
    <!-- Floating Edge Draw-Out Handle -->
    <button
      type="button"
      class="fs-edge-handle"
      :title="isCollapsed ? 'Expand sidebar (⌘B)' : 'Collapse sidebar (⌘B)'"
      :aria-label="isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'"
      :aria-expanded="!isCollapsed"
      @click="toggleSidebar"
    >
      <HugeiconsIcon
        :icon="ArrowRight01Icon"
        :size="12"
        class="fs-edge-chevron"
        :class="{ flipped: !isCollapsed }"
      />
    </button>

    <!-- Top Section: Rail Toggle + Primary CTA + Navigation -->
    <div class="fs-top">
      <!-- Sidebar Header Row (Workspace Brand + Toggle) -->
      <div class="fs-head">
        <div class="fs-brand" :title="workspaceName">
          <span class="fs-brand-mark">
            <img
              v-if="workspaceStore.activeWorkspace?.icon"
              :src="workspaceStore.activeWorkspace.icon"
              alt=""
              class="fs-brand-img"
            />
            <HugeiconsIcon v-else :icon="Compass01Icon" :size="15" />
          </span>
          <div class="fs-brand-copy">
            <span class="fs-brand-name">{{ workspaceName }}</span>
            <span class="fs-brand-sub">Workspace</span>
          </div>
        </div>

        <button
          type="button"
          class="fs-toggle-btn"
          :title="isCollapsed ? 'Expand sidebar (⌘B)' : 'Collapse sidebar (⌘B)'"
          :aria-label="isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          @click="toggleSidebar"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="18" height="18" rx="4" />
            <line x1="9" y1="3" x2="9" y2="21" />
          </svg>
        </button>
      </div>

      <!-- Primary CTA: New Computer -->
      <div v-if="authStore.isOwner" class="fs-cta-wrap">
        <button
          type="button"
          class="fs-cta-btn"
          @click="$emit('newComputer')"
        >
          <span class="fs-cta-ico">
            <HugeiconsIcon :icon="Add01Icon" :size="15" />
          </span>
          <span class="fs-cta-label">New computer</span>
          <span v-if="isCollapsed" class="fs-tooltip">New computer</span>
        </button>
      </div>

      <!-- Primary Workspace Navigation -->
      <div class="fs-group">
        <div class="fs-group-title">Workspace</div>
        <nav class="fs-nav">
          <!-- Computers -->
          <button
            type="button"
            class="fs-nav-item"
            :class="{ active: isComputersActive }"
            @click="router.push('/dashboard')"
          >
            <span class="fs-active-bar" aria-hidden="true" />
            <span class="fs-nav-ico">
              <HugeiconsIcon :icon="ComputerIcon" :size="16" />
            </span>
            <span class="fs-nav-label">Computers</span>
            <span v-if="activeCount > 0" class="fs-nav-pill">{{ activeCount }}</span>
            <span v-if="isCollapsed" class="fs-tooltip">
              Computers
              <span v-if="activeCount > 0" class="fs-tip-count">{{ activeCount }}</span>
            </span>
          </button>

          <!-- Collab -->
          <button
            type="button"
            class="fs-nav-item"
            :class="{ active: route.path === '/collab' }"
            @click="router.push('/collab')"
          >
            <span class="fs-active-bar" aria-hidden="true" />
            <span class="fs-nav-ico">
              <HugeiconsIcon :icon="UserGroupIcon" :size="16" />
              <span v-if="isCollapsed && collabCount > 0" class="fs-mini-dot" />
            </span>
            <span class="fs-nav-label">Collab</span>
            <span v-if="collabCount > 0" class="fs-nav-pill accent">{{ collabCount }}</span>
            <span v-if="isCollapsed" class="fs-tooltip">
              Collab
              <span v-if="collabCount > 0" class="fs-tip-count">{{ collabCount }}</span>
            </span>
          </button>

          <!-- Networks (owner only) -->
          <button
            v-if="authStore.isOwner"
            type="button"
            class="fs-nav-item"
            :class="{ active: route.path === '/network' }"
            @click="router.push('/network')"
          >
            <span class="fs-active-bar" aria-hidden="true" />
            <span class="fs-nav-ico">
              <HugeiconsIcon :icon="NetworkIcon" :size="16" />
            </span>
            <span class="fs-nav-label">Networks</span>
            <span v-if="isCollapsed" class="fs-tooltip">Networks</span>
          </button>

          <!-- Notifications Inbox -->
          <button
            type="button"
            class="fs-nav-item"
            :class="{ active: route.path === '/notifications' }"
            @click="router.push('/notifications')"
          >
            <span class="fs-active-bar" aria-hidden="true" />
            <span class="fs-nav-ico">
              <HugeiconsIcon :icon="BellIcon" :size="16" />
              <span v-if="isCollapsed && unreadCount > 0" class="fs-mini-dot live" />
            </span>
            <span class="fs-nav-label">Inbox</span>
            <span v-if="unreadCount > 0" class="fs-nav-pill live">{{ unreadCount }}</span>
            <span v-if="isCollapsed" class="fs-tooltip">
              Inbox
              <span v-if="unreadCount > 0" class="fs-tip-count">{{ unreadCount }}</span>
            </span>
          </button>
        </nav>
      </div>

      <div class="fs-divider" />

      <!-- Secondary Resources Navigation -->
      <div class="fs-group">
        <div class="fs-group-title">Resources</div>
        <nav class="fs-nav">
          <button
            type="button"
            class="fs-nav-item"
            :class="{ active: route.path.startsWith('/docs') }"
            @click="router.push('/docs')"
          >
            <span class="fs-active-bar" aria-hidden="true" />
            <span class="fs-nav-ico">
              <HugeiconsIcon :icon="BookOpen01Icon" :size="16" />
            </span>
            <span class="fs-nav-label">Documentation</span>
            <span v-if="isCollapsed" class="fs-tooltip">Documentation</span>
          </button>

          <button
            v-if="authStore.isOwner"
            type="button"
            class="fs-nav-item"
            @click="$emit('openWsSettings')"
          >
            <span class="fs-active-bar" aria-hidden="true" />
            <span class="fs-nav-ico">
              <HugeiconsIcon :icon="Setting06Icon" :size="16" />
            </span>
            <span class="fs-nav-label">Workspace Settings</span>
            <span v-if="isCollapsed" class="fs-tooltip">Workspace Settings</span>
          </button>
        </nav>
      </div>
    </div>

    <!-- Bottom Account Footer -->
    <div class="fs-footer">
      <!-- Account Popover Menu -->
      <Transition name="dropdown-fade">
        <div
          v-if="authStore.isOwner && showUserMenu"
          class="fs-user-popover ui-popover"
          @click.stop
        >
          <div class="fs-popover-head">
            <div class="fs-popover-avatar">
              <img
                v-if="authStore.avatarUrl"
                :src="authStore.avatarUrl"
                alt=""
              />
              <span v-else>{{ userInitial }}</span>
            </div>
            <div class="fs-popover-meta">
              <div class="fs-popover-name">{{ authStore.principalName }}</div>
              <div class="fs-popover-email">
                {{ authStore.user?.email || "@" + authStore.username }}
              </div>
            </div>
          </div>

          <div class="fs-popover-sep" />

          <div class="fs-popover-menu">
            <button
              v-if="authStore.hasAccount"
              type="button"
              class="ui-popover-item"
              @click="goProfile"
            >
              <HugeiconsIcon :icon="Setting06Icon" :size="14" />
              <span>Profile &amp; API Keys</span>
              <HugeiconsIcon :icon="ArrowRight01Icon" :size="12" class="fs-item-arrow" />
            </button>

            <button
              type="button"
              class="ui-popover-item"
              @click="openApiKeysModal"
            >
              <HugeiconsIcon :icon="CodeIcon" :size="14" />
              <span>Workspace API Keys</span>
              <HugeiconsIcon :icon="ArrowRight01Icon" :size="12" class="fs-item-arrow" />
            </button>

            <div class="fs-popover-sep" />

            <button
              type="button"
              class="ui-popover-item danger"
              @click="handleSignOut"
            >
              <HugeiconsIcon :icon="Logout01Icon" :size="14" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </Transition>

      <!-- Account Trigger Pill / Card -->
      <button
        v-if="authStore.isOwner"
        type="button"
        class="fs-user-card"
        :class="{ open: showUserMenu }"
        @click.stop="toggleUserMenu"
      >
        <span class="fs-user-avatar">
          <img
            v-if="authStore.avatarUrl"
            :src="authStore.avatarUrl"
            alt=""
          />
          <span v-else>{{ userInitial }}</span>
          <span class="fs-online-dot" aria-hidden="true" />
        </span>

        <span class="fs-user-copy">
          <span class="fs-user-name">{{ authStore.principalName }}</span>
          <span class="fs-user-handle">
            {{ authStore.hasAccount ? "@" + authStore.username : "Owner" }}
          </span>
        </span>

        <span class="fs-user-caret" :class="{ open: showUserMenu }">
          <HugeiconsIcon :icon="ChevronDownIcon" :size="11" />
        </span>

        <span v-if="isCollapsed && !showUserMenu" class="fs-tooltip">
          {{ authStore.principalName }}
        </span>
      </button>

      <div v-else class="fs-user-card static">
        <span class="fs-user-avatar">
          <span>{{ userInitial }}</span>
        </span>
        <span class="fs-user-copy">
          <span class="fs-user-name">{{ authStore.principalName }}</span>
          <span class="fs-user-handle">Invited Access</span>
        </span>
      </div>
    </div>

    <div
      v-if="showUserMenu"
      class="fs-backdrop"
      @click="showUserMenu = false"
    />
  </aside>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useNotificationStore } from "../stores/useNotificationStore.js";
import { useWorkspaceStore } from "../stores/useWorkspaceStore.js";
import { useSidebarStore } from "../stores/useSidebarStore.js";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Add01Icon,
  ArrowRight01Icon,
  BellIcon,
  BookOpen01Icon,
  ChevronDownIcon,
  CodeIcon,
  Compass01Icon,
  ComputerIcon,
  Logout01Icon,
  NetworkIcon,
  Setting06Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

const props = defineProps({
  collapsed: { type: Boolean, default: null },
});

const emit = defineEmits([
  "update:collapsed",
  "newComputer",
  "openWsSettings",
  "openWsSettingsTab",
]);

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
const containerStore = useContainerStore();
const notificationStore = useNotificationStore();
const workspaceStore = useWorkspaceStore();
const sidebarStore = useSidebarStore();

// Shared across route navigations; defaults to mini rail (true) on fresh page load
const isCollapsed = sidebarStore.isCollapsed;
const showUserMenu = ref(false);

watch(
  () => props.collapsed,
  (val) => {
    if (typeof val === "boolean" && val !== isCollapsed.value) {
      sidebarStore.setCollapsed(val);
    }
  },
);

const workspaceName = computed(
  () => workspaceStore.activeWorkspace?.name || "A2Compute",
);

const activeCount = computed(() => containerStore.activeContainers.length);
const collabCount = computed(() => containerStore.collabContainers.length);
const unreadCount = computed(() => notificationStore.unreadCount);

const isComputersActive = computed(
  () =>
    route.path === "/dashboard" ||
    route.path.startsWith("/computer/"),
);

const userInitial = computed(() =>
  (authStore.principalName || "A").slice(0, 1).toUpperCase(),
);

function toggleSidebar() {
  sidebarStore.toggle();
  emit("update:collapsed", isCollapsed.value);
}

function toggleUserMenu() {
  showUserMenu.value = !showUserMenu.value;
}

function goProfile() {
  showUserMenu.value = false;
  router.push("/profile");
}

function openApiKeysModal() {
  showUserMenu.value = false;
  emit("openWsSettingsTab", "apikeys");
}

async function handleSignOut() {
  showUserMenu.value = false;
  await authStore.logout();
  router.replace("/login");
}

function onKeydown(e) {
  if (
    e.target.tagName === "INPUT" ||
    e.target.tagName === "SELECT" ||
    e.target.tagName === "TEXTAREA" ||
    e.target.isContentEditable
  ) {
    return;
  }
  if ((e.metaKey || e.ctrlKey) && (e.key === "b" || e.key === "B")) {
    e.preventDefault();
    toggleSidebar();
  }
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));
</script>

<style scoped>
/* --- Obsidian Collapsible Sidebar Rail --- */
.fs-sidebar {
  position: relative;
  width: 238px;
  background: linear-gradient(180deg, #0b0b0d 0%, #09090b 100%);
  border-right: 1px solid rgba(255, 255, 255, 0.075);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 12px 10px;
  flex-shrink: 0;
  box-sizing: border-box;
  z-index: 30;
  font-family: var(--font-ui);
  transition:
    width 0.26s cubic-bezier(0.22, 1, 0.36, 1),
    padding 0.26s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.26s ease;
}

.fs-sidebar.expanded {
  box-shadow: 14px 0 40px rgba(0, 0, 0, 0.34);
}

.fs-sidebar.collapsed {
  width: 60px;
  padding: 12px 10px;
}

/* --- Floating Edge Draw-Out Handle --- */
.fs-edge-handle {
  position: absolute;
  top: 20px;
  right: -11px;
  width: 22px;
  height: 22px;
  border-radius: 9999px;
  background: #141417;
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #a1a1aa;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 35;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.55);
  opacity: 0.72;
  transition:
    opacity 0.16s ease,
    background 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease,
    transform 0.16s ease;
}

.fs-sidebar:hover .fs-edge-handle,
.fs-edge-handle:focus-visible {
  opacity: 1;
}

.fs-edge-handle:hover {
  background: #1f1f24;
  border-color: rgba(255, 255, 255, 0.28);
  color: #ffffff;
  transform: scale(1.06);
}

.fs-edge-chevron {
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
}

.fs-edge-chevron.flipped {
  transform: rotate(180deg);
}

/* --- Top Block --- */
.fs-top {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

/* Header Brand + Toggle Row */
.fs-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 36px;
  padding: 0 2px;
  min-width: 0;
}

.fs-sidebar.collapsed .fs-head {
  justify-content: center;
  padding: 0;
}

.fs-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  overflow: hidden;
  transition: opacity 0.18s ease, max-width 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  max-width: 174px;
  opacity: 1;
}

.fs-sidebar.collapsed .fs-brand {
  max-width: 0;
  opacity: 0;
  pointer-events: none;
}

.fs-brand-mark {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #f4f4f5;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}

.fs-brand-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.fs-brand-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.fs-brand-name {
  font-size: var(--text-size-sm);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fs-brand-sub {
  font-size: 11px;
  color: var(--text-body);
  line-height: 1.2;
}

.fs-toggle-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: #a1a1aa;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.fs-toggle-btn:hover {
  background: rgba(255, 255, 255, 0.09);
  border-color: rgba(255, 255, 255, 0.18);
  color: #ffffff;
}

/* --- Primary CTA Button ("New computer") --- */
.fs-cta-wrap {
  display: flex;
  justify-content: center;
}

.fs-cta-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: 100%;
  height: 36px;
  padding: 0 14px;
  border-radius: 9999px;
  background: #f2f2f2;
  border: 1px solid #f2f2f2;
  color: #09090b;
  font-size: var(--text-size-sm);
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition:
    width 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    padding 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    background 0.15s ease,
    transform 0.12s ease,
    box-shadow 0.15s ease;
}

.fs-cta-btn:hover {
  background: #ffffff;
  border-color: #ffffff;
  box-shadow: 0 6px 18px rgba(255, 255, 255, 0.12);
}

.fs-cta-btn:active {
  transform: scale(0.97);
}

.fs-sidebar.collapsed .fs-cta-btn {
  width: 36px;
  padding: 0;
  gap: 0;
}

.fs-cta-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.fs-cta-label {
  overflow: hidden;
  max-width: 140px;
  opacity: 1;
  transition:
    max-width 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.16s ease;
}

.fs-sidebar.collapsed .fs-cta-label {
  max-width: 0;
  opacity: 0;
}

/* --- Navigation Groups & Items --- */
.fs-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.fs-group-title {
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: #52525b;
  padding: 0 10px;
  height: 16px;
  line-height: 16px;
  white-space: nowrap;
  overflow: hidden;
  opacity: 1;
  transition:
    height 0.22s ease,
    opacity 0.16s ease,
    margin 0.22s ease;
}

.fs-sidebar.collapsed .fs-group-title {
  height: 0;
  opacity: 0;
  padding: 0;
  pointer-events: none;
}

.fs-nav {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.fs-sidebar.collapsed .fs-nav {
  align-items: center;
}

.fs-nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 36px;
  padding: 0 11px;
  border-radius: 10px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-body);
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition:
    width 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    padding 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    background 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.fs-sidebar.collapsed .fs-nav-item {
  width: 38px;
  height: 38px;
  padding: 0;
  justify-content: center;
  gap: 0;
  border-radius: 11px;
}

.fs-nav-item:hover {
  background: rgba(255, 255, 255, 0.055);
  border-color: rgba(255, 255, 255, 0.08);
  color: var(--text-heading);
}

.fs-nav-item.active {
  background: rgba(255, 255, 255, 0.095);
  border-color: rgba(255, 255, 255, 0.14);
  color: var(--text-heading);
  font-weight: 600;
}

/* Crisp Left Active Accent Bar */
.fs-active-bar {
  position: absolute;
  left: -10px;
  top: 50%;
  transform: translateY(-50%) scaleY(0);
  width: 3px;
  height: 18px;
  border-radius: 0 9999px 9999px 0;
  background: #ffffff;
  opacity: 0;
  transition:
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.18s ease;
}

.fs-nav-item.active .fs-active-bar {
  transform: translateY(-50%) scaleY(1);
  opacity: 1;
}

.fs-sidebar.collapsed .fs-active-bar {
  left: -11px;
}

.fs-nav-ico {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.fs-mini-dot {
  position: absolute;
  top: -2px;
  right: -3px;
  width: 7px;
  height: 7px;
  border-radius: 9999px;
  background: #a5b4fc;
  border: 1.5px solid #0a0a0b;
}

.fs-mini-dot.live {
  background: #34d399;
}

.fs-nav-label {
  flex: 1;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 1;
  transition:
    opacity 0.16s ease,
    max-width 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  max-width: 150px;
}

.fs-sidebar.collapsed .fs-nav-label {
  flex: 0;
  max-width: 0;
  opacity: 0;
}

.fs-nav-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.08);
  color: #d4d4d8;
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
  transition: opacity 0.15s ease, max-width 0.2s ease;
}

.fs-nav-pill.accent {
  background: rgba(129, 140, 248, 0.18);
  color: #c7d2fe;
}

.fs-nav-pill.live {
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
}

.fs-sidebar.collapsed .fs-nav-pill {
  display: none;
}

/* Divider */
.fs-divider {
  height: 1px;
  background: rgba(255, 255, 255, 0.065);
  margin: 0 6px;
}

.fs-sidebar.collapsed .fs-divider {
  width: 24px;
  margin: 0 auto;
}

/* --- Instant Obsidian Tooltips (Mini Mode) --- */
.fs-tooltip {
  position: absolute;
  left: calc(100% + 12px);
  top: 50%;
  transform: translateY(-50%) translateX(-4px);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 8px;
  background: #141417;
  border: 1px solid rgba(255, 255, 255, 0.13);
  color: #f4f4f5;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.65);
  pointer-events: none;
  opacity: 0;
  z-index: 60;
  transition:
    opacity 0.14s ease,
    transform 0.14s cubic-bezier(0.22, 1, 0.36, 1);
}

.fs-cta-btn:hover .fs-tooltip,
.fs-nav-item:hover .fs-tooltip,
.fs-user-card:hover .fs-tooltip {
  opacity: 1;
  transform: translateY(-50%) translateX(0);
}

.fs-tip-count {
  padding: 1px 5px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.1);
  color: #d4d4d8;
  font-size: 10px;
  font-weight: 600;
}

/* --- Bottom Account Card & Popover --- */
.fs-footer {
  position: relative;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.065);
  display: flex;
  justify-content: center;
}

.fs-sidebar.collapsed .fs-footer {
  border-top-color: transparent;
  padding-top: 4px;
}

.fs-user-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 7px 9px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.07);
  color: #f4f4f5;
  cursor: pointer;
  text-align: left;
  white-space: nowrap;
  transition:
    width 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    padding 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    background 0.15s ease,
    border-color 0.15s ease;
}

.fs-user-card:hover,
.fs-user-card.open {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.15);
}

.fs-user-card.static {
  cursor: default;
}

.fs-user-card.static:hover {
  background: rgba(255, 255, 255, 0.03);
  border-color: rgba(255, 255, 255, 0.07);
}

.fs-sidebar.collapsed .fs-user-card {
  width: 38px;
  height: 38px;
  padding: 0;
  gap: 0;
  justify-content: center;
  border-radius: 9999px;
  background: transparent;
  border-color: transparent;
}

.fs-sidebar.collapsed .fs-user-card:hover {
  background: rgba(255, 255, 255, 0.07);
}

.fs-user-avatar {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #f4f4f5;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.fs-user-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: inherit;
}

.fs-online-dot {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: #34d399;
  border: 2px solid #09090b;
}

.fs-user-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  max-width: 140px;
  opacity: 1;
  transition:
    max-width 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.16s ease;
}

.fs-sidebar.collapsed .fs-user-copy {
  flex: 0;
  max-width: 0;
  opacity: 0;
}

.fs-user-name {
  font-size: var(--text-size-sm);
  font-weight: 600;
  color: var(--text-heading);
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fs-user-handle {
  font-size: 11.5px;
  color: var(--text-body);
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fs-user-caret {
  color: #71717a;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  transition: transform 0.2s ease, opacity 0.15s ease;
}

.fs-user-caret.open {
  transform: rotate(180deg);
}

.fs-sidebar.collapsed .fs-user-caret {
  display: none;
}

/* Account Popover */
.fs-user-popover {
  position: absolute;
  bottom: calc(100% + 10px);
  left: 0;
  width: 244px;
  padding: 10px;
  z-index: 100;
  display: flex;
  flex-direction: column;
}

.fs-sidebar.collapsed .fs-user-popover {
  left: calc(100% + 10px);
  bottom: 0;
}

.fs-popover-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 4px 6px;
}

.fs-popover-avatar {
  width: 36px;
  height: 36px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #f4f4f5;
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}

.fs-popover-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.fs-popover-meta {
  min-width: 0;
  flex: 1;
}

.fs-popover-name {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: 600;
  color: var(--text-heading);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fs-popover-email {
  font-size: 12px;
  color: var(--text-body);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-top: 1px;
}

.fs-popover-sep {
  height: 1px;
  background: rgba(255, 255, 255, 0.07);
  margin: 6px 0;
}

.fs-popover-menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.fs-item-arrow {
  margin-left: auto;
  color: #71717a;
}

.fs-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
}
</style>
