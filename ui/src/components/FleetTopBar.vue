<template>
  <header class="top-bar">
    <div class="top-bar-left">
      <nav class="ui-breadcrumb" aria-label="Breadcrumb">
        <div class="ws-trigger-wrap">
          <button
            v-if="authStore.isOwner"
            class="ws-trigger"
            :class="{ open: showWsDropdown }"
            @click.stop="toggleWsDropdown"
            title="Switch Workspace"
          >
            <span class="ws-trigger-icon">
              <img
                v-if="store.activeWorkspace?.icon"
                :src="store.activeWorkspace.icon"
                class="ws-header-logo-img"
                alt="Logo"
              />
              <HugeiconsIcon v-else :icon="Compass01Icon" :size="15" />
            </span>
            <span class="ws-trigger-name">{{
              store.activeWorkspace ? store.activeWorkspace.name : "Workspace"
            }}</span>
            <span class="ws-trigger-arrows">
              <HugeiconsIcon :icon="ArrowUpDownIcon" :size="11" />
            </span>
          </button>

          <div v-else class="ws-trigger static">
            <span class="ws-trigger-icon">
              <HugeiconsIcon :icon="Compass01Icon" :size="15" />
            </span>
            <span class="ws-trigger-name">Shared Access</span>
          </div>

          <Transition name="dropdown-fade">
            <div v-if="authStore.isOwner && showWsDropdown" class="ws-dropdown ui-popover" @click.stop>
              <div class="ws-dropdown-search">
                <span class="search-icon">
                  <HugeiconsIcon :icon="Search01Icon" :size="13" />
                </span>
                <input
                  v-model="wsSearchQuery"
                  placeholder="Find workspace..."
                  ref="wsSearchInput"
                  autofocus
                />
              </div>
              <div class="ws-dropdown-list">
                <div
                  v-for="ws in filteredWorkspaces"
                  :key="ws.id"
                  class="ws-dropdown-item"
                  :class="{ active: ws.id === store.activeWorkspaceId }"
                  @click="selectWorkspace(ws.id)"
                >
                  <span class="ws-item-logo">
                    <img
                      v-if="ws.icon"
                      :src="ws.icon"
                      class="ws-dropdown-logo-img"
                      alt="Logo"
                    />
                    <HugeiconsIcon v-else :icon="Compass01Icon" :size="15" />
                  </span>
                  <span class="ws-item-title">{{ ws.name }}</span>
                  <span
                    v-if="ws.id === store.activeWorkspaceId"
                    class="ws-item-check"
                  >
                    <HugeiconsIcon :icon="CheckIcon" :size="12" />
                  </span>
                </div>
                <div
                  v-if="filteredWorkspaces.length === 0"
                  class="ws-dropdown-empty"
                >
                  No workspaces found
                </div>
              </div>
              <div class="ws-dropdown-divider" />
              <div class="ws-dropdown-actions">
                <button class="ws-dropdown-action-btn" @click="onCreateWs">
                  <span class="action-icon">
                    <HugeiconsIcon :icon="Add01Icon" :size="13" />
                  </span>
                  <span>New workspace</span>
                </button>
                <button class="ws-dropdown-action-btn" @click="onOpenSettings">
                  <span class="action-icon">
                    <HugeiconsIcon :icon="Setting06Icon" :size="13" />
                  </span>
                  <span>Workspace settings</span>
                  <span class="kbd-shortcut">⌘ ,</span>
                </button>
              </div>
            </div>
          </Transition>
        </div>

        <svg
          class="ui-crumb-sep"
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>

        <div class="ui-crumb-current">
          <span class="ui-crumb-icon">
            <HugeiconsIcon :icon="resolvedIcon" :size="13" />
          </span>
          <span class="ui-page-title">{{ pageTitle }}</span>
        </div>

        <span class="ui-count-pill">{{ pageCount }}</span>
      </nav>

      <div
        v-if="showWsDropdown"
        class="dropdown-backdrop"
        @click="showWsDropdown = false"
      />
    </div>

    <div class="top-bar-right">
      <button
        v-if="showNewComputer && authStore.isOwner"
        class="ui-pill-btn primary"
        @click="$emit('newComputer')"
        title="Create new computer"
      >
        <HugeiconsIcon :icon="Add01Icon" :size="13" />
        <span>New computer</span>
      </button>

      <span v-if="showNewComputer && authStore.isOwner" class="ui-header-divider" />

      <button
        v-if="authStore.hasAccount"
        class="ui-pill-btn profile-pill-btn"
        @click="router.push('/profile')"
        title="Account & CLI API Keys"
      >
        <span class="profile-pill-avatar">
          <img
            v-if="authStore.avatarUrl"
            :src="authStore.avatarUrl"
            alt=""
          />
          <span v-else>{{ (authStore.principalName || "A").slice(0, 1).toUpperCase() }}</span>
        </span>
        <span class="profile-pill-name">{{ authStore.principalName }}</span>
      </button>

      <template v-else-if="!authStore.isOwner">
        <span class="ui-status-pill">{{ authStore.principalName }}</span>
        <button
          class="ui-pill-btn sm"
          @click="signOut"
          title="Leave invited session"
        >
          Sign out
        </button>
      </template>

      <NotificationBell />
    </div>
  </header>
</template>

<script setup>
// Top bar for the fleet view: workspace switcher breadcrumb, count pill, primary CTA, account pill & notifications.
// Emits: toggleSidebar, openCreateWs, openWsSettings, newComputer
// Exposes: focusSearch() - programmatically opens the workspace search dropdown

import { ref, computed, watch, nextTick } from "vue";
import { useRouter } from "vue-router";
import { useWorkspaceStore } from "../stores/useWorkspaceStore.js";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import NotificationBell from "./NotificationBell.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Add01Icon,
  BellIcon,
  Compass01Icon,
  ComputerIcon,
  ArrowUpDownIcon,
  Search01Icon,
  CheckIcon,
  Setting06Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

const props = defineProps({
  title: { type: String, default: "Computers" },
  count: { type: Number, default: null },
  showNewComputer: { type: Boolean, default: false },
  icon: { type: Object, default: null },
});

const emit = defineEmits([
  "toggleSidebar",
  "openCreateWs",
  "openWsSettings",
  "newComputer",
]);

const router = useRouter();
const authStore = useAuthStore();
const store = useWorkspaceStore();
const containerStore = useContainerStore();
const showWsDropdown = ref(false);
const wsSearchQuery = ref("");
const wsSearchInput = ref(null);

const pageTitle = computed(() => props.title || "Computers");
const pageCount = computed(() =>
  props.count !== null ? props.count : containerStore.activeContainers.length,
);

const resolvedIcon = computed(() => {
  if (props.icon) return props.icon;
  const t = pageTitle.value.toLowerCase();
  if (t.includes("collab")) return UserGroupIcon;
  if (t.includes("notif")) return BellIcon;
  return ComputerIcon;
});

const filteredWorkspaces = computed(() => {
  const q = wsSearchQuery.value.trim().toLowerCase();
  if (!q) return store.workspaces;
  return store.workspaces.filter((w) => w.name.toLowerCase().includes(q));
});

watch(showWsDropdown, (val) => {
  if (val) {
    wsSearchQuery.value = "";
    nextTick(() => wsSearchInput.value?.focus());
  }
});

function toggleWsDropdown() {
  showWsDropdown.value = !showWsDropdown.value;
}

function selectWorkspace(wsId) {
  store.setActiveWorkspace(wsId);
  showWsDropdown.value = false;
}

function focusSearch() {
  showWsDropdown.value = true;
}

function onCreateWs() {
  showWsDropdown.value = false;
  emit("openCreateWs");
}

function onOpenSettings() {
  showWsDropdown.value = false;
  emit("openWsSettings");
}

async function signOut() {
  await authStore.logout();
  router.replace("/login");
}

defineExpose({ focusSearch });
</script>
