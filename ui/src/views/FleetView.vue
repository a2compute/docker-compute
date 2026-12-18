<template>
  <div
    class="fleet-container"
    :class="{ 'sidebar-collapsed': isSidebarCollapsed }"
  >
    <FleetTopBar
      ref="topBar"
      :title="isCollabView ? 'Collab' : 'Computers'"
      :count="displayedContainers.length"
      :show-new-computer="!isCollabView"
      @toggle-sidebar="isSidebarCollapsed = !isSidebarCollapsed"
      @open-create-ws="showAddWsModal = true"
      @open-ws-settings="openWsSettings()"
      @new-computer="showAddModal = true"
    />

    <div class="fleet-body">
      <FleetSidebar
        v-model:collapsed="isSidebarCollapsed"
        @new-computer="showAddModal = true"
        @open-ws-settings="openWsSettings()"
        @open-ws-settings-tab="openWsSettingsTab"
      />

      <main class="main-content">
        <div
          v-if="isCollabView && displayedContainers.length === 0"
          class="collab-empty-state"
        >
          <div class="collab-empty-icon">
            <HugeiconsIcon :icon="UserGroupIcon" :size="28" />
          </div>
          <h3>No collaboration PCs yet</h3>
          <p>
            Accepted PC invitations from other users will appear here with your granted role and permissions.
          </p>
        </div>

        <div v-else class="computer-grid">
          <!-- show in reverse order of creation -->
          <AgentCard
            v-for="agent in displayedContainers.slice().reverse()"
            :key="agent.id"
            :agent="agent"
            :is-hovering="hovering === agent.id"
            @open="openAgent"
            @hover="hovering = $event"
            @contextmenu="openMenu"
          />
        </div>
      </main>
    </div>

    <!-- Context menu -->
    <div
      v-if="ctxMenu.visible"
      class="ctx-menu"
      :style="{ top: ctxMenu.y + 'px', left: ctxMenu.x + 'px' }"
      @click.stop
    >
      <button
        v-if="canPerm(ctxMenu.agent, 'pc:view')"
        class="ctx-item"
        @click="openAgentUsage(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="Analytics01Icon" :size="13" />
        Usage
      </button>
      <button
        v-if="canPerm(ctxMenu.agent, 'pc:view')"
        class="ctx-item"
        @click="openAgentHistory(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="Clock01Icon" :size="13" />
        History
      </button>
      <button
        v-if="canPerm(ctxMenu.agent, 'pc:snapshots:read')"
        class="ctx-item"
        @click="openAgentSnapshots(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="Layers01Icon" :size="13" />
        Snapshots
      </button>
      <button
        v-if="canPerm(ctxMenu.agent, 'pc:view')"
        class="ctx-item"
        @click="openAgentSchedules(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="Calendar02Icon" :size="13" />
        Schedules
      </button>
      <button
        v-if="canPerm(ctxMenu.agent, 'pc:iam:admin')"
        class="ctx-item"
        @click="openAgentAccess(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="UserGroupIcon" :size="13" />
        Access &amp; Agents
      </button>
      <button
        class="ctx-item"
        @click="
          openAgent(ctxMenu.agent);
          ctxMenu.visible = false;
        "
      >
        <HugeiconsIcon :icon="ArrowUpRight01Icon" :size="14" />
        Open
      </button>
      <button
        v-if="canPerm(ctxMenu.agent, 'pc:lifecycle')"
        class="ctx-item"
        @click="startAgent(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="PlayIcon" :size="14" />
        Start
      </button>
      <button
        v-if="canPerm(ctxMenu.agent, 'pc:lifecycle')"
        class="ctx-item"
        @click="stopAgent(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="StopIcon" :size="14" />
        Stop
      </button>
      <button
        v-if="canPerm(ctxMenu.agent, 'pc:lifecycle')"
        class="ctx-item"
        @click="restartAgent(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="Refresh01Icon" :size="14" />
        Restart
      </button>
      <button
        v-if="authStore.isOwnerOf(ctxMenu.agent)"
        class="ctx-item"
        @click="cloneAgent(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="Copy01Icon" :size="14" />
        Clone
      </button>
      <div v-if="authStore.isOwnerOf(ctxMenu.agent)" class="ctx-sep" />
      <button
        v-if="authStore.isOwnerOf(ctxMenu.agent)"
        class="ctx-item danger"
        @click="deleteAgent(ctxMenu.agent)"
      >
        <HugeiconsIcon :icon="Delete01Icon" :size="14" />
        Delete
      </button>
    </div>
    <div
      v-if="ctxMenu.visible"
      class="ctx-backdrop"
      @click="ctxMenu.visible = false"
    />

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

    <!-- Creation progress and all lifecycle toasts are rendered globally by ToastContainer in App.vue -->
  </div>
</template>

<script setup>
// Root fleet view: orchestrates layout, keyboard shortcuts, and agent CRUD.
// Sub-components handle their own UI; this file coordinates shared state and API calls.

import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useWorkspaceStore } from "../stores/useWorkspaceStore.js";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useSidebarStore } from "../stores/useSidebarStore.js";
import { useConfirm } from "../helpers/useConfirm.js";
import {
  startContainer,
  stopContainer,
  restartContainer,
  deleteContainer,
  cloneContainer,
} from "../helpers/fleetApi.js";
import FleetTopBar from "../components/FleetTopBar.vue";
import FleetSidebar from "../components/FleetSidebar.vue";
import AgentCard from "../components/AgentCard.vue";
import NewComputerModal from "../components/NewComputerModal.vue";
import CreateWorkspaceModal from "../components/CreateWorkspaceModal.vue";
import WorkspaceSettingsModal from "../components/WorkspaceSettingsModal.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  ArrowUpRight01Icon,
  PlayIcon,
  StopIcon,
  Refresh01Icon,
  Copy01Icon,
  Delete01Icon,
  Analytics01Icon,
  Calendar02Icon,
  Clock01Icon,
  Layers01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
const workspaceStore = useWorkspaceStore();
const containerStore = useContainerStore();

const isCollabView = computed(() => route.path === "/collab");
const displayedContainers = computed(() =>
  isCollabView.value
    ? containerStore.collabContainers
    : containerStore.activeContainers,
);

function canPerm(agent, scope) {
  return authStore.hasPermission(agent, scope);
}
const topBar = ref(null);
const hovering = ref(null);
const { isCollapsed: isSidebarCollapsed } = useSidebarStore();
const showAddModal = ref(false);
const showAddWsModal = ref(false);
const showWsSettingsModal = ref(false);
const wsSettingsTab = ref("workspace");
const ctxMenu = ref({ visible: false, x: 0, y: 0, agent: null });
const toastStore = useToastStore();
const { show: confirmDialog } = useConfirm();

// Creation-batch progress state (display managed via toastStore)
const containerBaseline = ref(0);
let _batchCount = 0;
let _batchActive = false;

function onBatchStart({ total, name }) {
  if (_batchActive) {
    // Accumulate into the in-progress batch — don't reset the baseline
    _batchCount += total;
    toastStore.update("creation-batch", {
      title: "Creating computers",
      duration: null,
    });
  } else {
    _batchActive = true;
    _batchCount = total;
    containerBaseline.value = containerStore.containers.length;
    toastStore.add({
      id: "creation-batch",
      title: name ? `Creating "${name}"` : "Creating computers",
      subtitle: `0 / ${_batchCount} ready`,
      type: "progress",
      duration: null,
    });
  }
}

watch(
  () => containerStore.containers.length,
  (newLen) => {
    if (!_batchActive) return;
    const completed = Math.min(newLen - containerBaseline.value, _batchCount);
    if (completed <= 0) return;
    toastStore.update("creation-batch", {
      subtitle: `${completed} / ${_batchCount} ready`,
    });
    if (completed >= _batchCount) {
      _batchActive = false;
      toastStore.update("creation-batch", {
        type: "success",
        title: "Computers ready",
        subtitle: null,
        duration: 2500,
      });
    }
  },
);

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

function openAgent(agent) {
  if (!authStore.isOwnerOf(agent) && !canPerm(agent, "pc:gui") && !canPerm(agent, "pc:exec")) {
    router.push(`/computer/${agent.id}/view`);
    return;
  }
  router.push(`/computer/${agent.id}`);
}

function openAgentUsage(agent) {
  router.push(`/computer/${agent.id}/usage`);
}

function openAgentHistory(agent) {
  ctxMenu.value.visible = false;
  router.push(`/computer/${agent.id}/history`);
}

function openAgentSchedules(agent) {
  ctxMenu.value.visible = false;
  router.push(`/computer/${agent.id}/schedules`);
}

function openAgentSnapshots(agent) {
  ctxMenu.value.visible = false;
  router.push(`/computer/${agent.id}/snapshots`);
}

function openAgentAccess(agent) {
  ctxMenu.value.visible = false;
  router.push(`/computer/${agent.id}/access`);
}

function openMenu(agent, e) {
  ctxMenu.value = { visible: true, x: e.clientX, y: e.clientY, agent };
}

async function startAgent(agent) {
  ctxMenu.value.visible = false;
  const { name } = agent;
  const identifier = agent.containerId || agent.name;
  toastStore.add({
    id: `toast-start-${name}`,
    title: `Starting ${name}...`,
    type: "pending",
    duration: 20000,
  });
  try {
    await startContainer(agent.hostname, identifier);
  } catch (err) {
    console.error("Failed to start container:", err);
    toastStore.update(`toast-start-${name}`, {
      title: `Failed to start ${name}`,
      type: "error",
      duration: 4000,
    });
  }
}

async function stopAgent(agent) {
  ctxMenu.value.visible = false;
  const { name } = agent;
  const identifier = agent.containerId || agent.name;
  toastStore.add({
    id: `toast-stop-${name}`,
    title: `Stopping ${name}...`,
    type: "pending",
    duration: 20000,
  });
  try {
    await stopContainer(agent.hostname, identifier);
  } catch (err) {
    console.error("Failed to stop container:", err);
    toastStore.update(`toast-stop-${name}`, {
      title: `Failed to stop ${name}`,
      type: "error",
      duration: 4000,
    });
  }
}

async function restartAgent(agent) {
  ctxMenu.value.visible = false;
  const { name } = agent;
  const identifier = agent.containerId || agent.name;
  toastStore.add({
    id: `toast-restart-${name}`,
    title: `Restarting ${name}...`,
    type: "pending",
    duration: 20000,
  });
  try {
    await restartContainer(agent.hostname, identifier);
  } catch (err) {
    console.error("Failed to restart container:", err);
    toastStore.update(`toast-restart-${name}`, {
      title: `Failed to restart ${name}`,
      type: "error",
      duration: 4000,
    });
  }
}

function cloneAgent(agent) {
  ctxMenu.value.visible = false;
  onBatchStart({ total: 1, name: `${agent.name} (clone)` });
  cloneContainer(agent.hostname, {
    source: agent.containerId,
    name: agent.name,
    modelType: agent.type,
    workspaceId: agent.workspaceId || workspaceStore.activeWorkspaceId,
  })
    .then((data) => {
      if (data.success && data.data) containerStore.syncContainer(data.data);
    })
    .catch((err) => {
      console.error("Failed to clone container:", err);
      // mark the creation-batch toast as failed if it's still showing
      if (_batchActive) {
        _batchActive = false;
        toastStore.update("creation-batch", {
          title: "Clone failed",
          type: "error",
          subtitle: null,
          duration: 4000,
        });
      }
    });
}

async function deleteAgent(agent) {
  if (
    !(await confirmDialog({
      title: "Delete computer",
      message: `"${agent.name}" will be permanently deleted. This cannot be undone.`,
      confirmLabel: "Delete",
    }))
  )
    return;
  ctxMenu.value.visible = false;
  const { name } = agent;
  const identifier = agent.containerId || agent.name;
  toastStore.add({
    id: `toast-delete-${name}`,
    title: `Deleting ${name}...`,
    type: "pending",
    duration: 20000,
  });
  try {
    await deleteContainer(agent.hostname, identifier);
    // Don't remove from store here — container:deleted WebSocket event handles both
    // the store removal and the toast completion (in App.vue handleWsMessage).
  } catch (err) {
    console.error("Failed to delete container:", err);
    toastStore.update(`toast-delete-${name}`, {
      title: `Failed to delete ${name}`,
      type: "error",
      duration: 4000,
    });
  }
}

function onKey(e) {
  if (
    e.target.tagName === "INPUT" ||
    e.target.tagName === "SELECT" ||
    e.target.tagName === "TEXTAREA"
  )
    return;
  if (!authStore.isOwner) return;
  if ((e.metaKey || e.ctrlKey) && e.key === ",") {
    e.preventDefault();
    openWsSettings();
  } else if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
    e.preventDefault();
    topBar.value?.focusSearch();
  } else if (e.key === "n" || e.key === "N") {
    showAddModal.value = true;
  }
}

onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));
</script>

<style src="../assets/css/FleetView.css"></style>
