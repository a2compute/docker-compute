<template>
  <div class="workspace" v-if="agent">
    <!-- Top bar -->
    <header class="ws-header">
      <div class="ws-header-left">
        <button
          class="ws-circle-btn"
          @click="router.push('/dashboard')"
          title="Back to computers"
          aria-label="Back to computers"
        >
          <HugeiconsIcon :icon="ArrowLeft01Icon" :size="15" />
        </button>

        <nav class="ws-breadcrumb" aria-label="Breadcrumb">
          <button
            class="ws-crumb-link"
            @click="router.push('/dashboard')"
            :title="isOwner && parentWs ? parentWs.name : 'Computers'"
          >
            {{ isOwner && parentWs ? parentWs.name : "Computers" }}
          </button>

          <svg
            class="ws-crumb-sep"
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>

          <div class="ws-crumb-current">
            <span class="ws-crumb-icon">
              <HugeiconsIcon
                :icon="agent.type === 'terminal' ? TerminalIcon : ComputerIcon"
                :size="13"
              />
            </span>
            <span class="ws-title">{{ agent.name }}</span>
          </div>

          <span
            class="ws-status-pill"
            :class="{ booting: agent.pending, live: !agent.pending }"
          >
            <span class="ws-status-dot" />
            {{ agent.pending ? "Booting" : "Running" }}
          </span>
        </nav>
      </div>

      <div class="ws-header-right">
        <button
          class="ws-pill-btn"
          @click="router.push(`/computer/${agent.id}/schedules`)"
          title="Schedule start, code execution & shutdown"
        >
          <HugeiconsIcon :icon="Calendar02Icon" :size="13" />
          <span>Schedules</span>
        </button>

        <button
          v-if="canGui || canIamAdmin"
          class="ws-pill-btn"
          :class="{ active: showCollab }"
          @click="toggleCollab"
          title="GUI lock coordination"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
          <span>Collab</span>
        </button>

        <button
          v-if="canExec"
          class="ws-pill-btn"
          :class="{ active: showTerminal }"
          @click="showTerminal = !showTerminal"
          title="Toggle terminal"
        >
          <HugeiconsIcon :icon="TerminalIcon" :size="13" />
          <span>Terminal</span>
        </button>

        <span class="ws-header-divider" />

        <button
          @click.stop="openViewMode"
          class="ws-pill-btn primary"
          title="Open full-screen view in new tab"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.1"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            <polyline points="15 3 21 3 21 9" />
            <line x1="10" y1="14" x2="21" y2="3" />
          </svg>
          <span>Large View</span>
        </button>

        <button
          class="ws-circle-btn"
          title="Toggle fullscreen"
          aria-label="Toggle fullscreen"
          @click="toggleFullscreen"
        >
          <HugeiconsIcon :icon="Maximize01Icon" :size="14" />
        </button>

        <NotificationBell />
      </div>
    </header>

    <!-- Body: VNC + resizable right panel -->
    <div class="ws-body" :class="{ 'is-dragging': draggingChat }">
      <!-- Left: Curved VNC display -->
      <div class="ws-left" v-if="agent.type !== 'terminal'">
        <div class="vnc-area" ref="vncArea">
          <ComputerDisplay
            ref="computerDisplay"
            :hostname="agent.hostname"
            :port="agent.port"
            :password="agent.password"
            :name="agent.name"
            :container-name="agent.containerId || agent.name"
            :read-only="!canGui"
            :can-control="canGui"
            :can-lifecycle="canLifecycle"
            :is-owner="isOwner"
            :pending="!!agent.pending"
            :type="agent.type || 'desktop'"
            :audio-port="agent.audioPort || null"
            :agent-id="agent.id"
            :width="agent.width || 1024"
            :height="agent.height || 768"
            @ready="(h) => (handle = h)"
            @delete="onContainerDeleted"
          />
        </div>
      </div>

      <!-- Sleek vertical drag handle -->
      <div
        v-if="
          ((showTerminal && canExec) || (showCollab && (canGui || canIamAdmin))) &&
          agent.type !== 'terminal'
        "
        class="drag-handle vertical"
        @pointerdown="startChatDrag"
        @pointermove="onChatDrag"
        @pointerup="stopChatDrag"
        @pointercancel="stopChatDrag"
        :class="{ dragging: draggingChat }"
        title="Drag to resize panel"
      >
        <span class="drag-pill" />
      </div>

      <!-- Right: Terminal / Collab Locks panel -->
      <div
        v-if="(showTerminal && canExec) || (showCollab && (canGui || canIamAdmin))"
        class="ws-terminal"
        :class="{ 'full-width': agent.type === 'terminal' }"
        :style="
          agent.type === 'terminal'
            ? { width: '100%' }
            : { width: terminalWidth + 'px' }
        "
      >
        <!-- GUI Locks & Access Panel -->
        <div v-if="showCollab" class="collab-pane">
          <div class="collab-lock-bar">
            <span class="collab-lock-status">
              <span class="collab-lock-label">GUI Lock</span>
              <strong>{{ guiLock ? guiLock.holderName : "Unlocked" }}</strong>
            </span>
            <div class="collab-lock-actions">
              <button
                v-if="canGui"
                class="collab-sm-btn"
                @click="acquireGuiLock"
              >
                Acquire
              </button>
              <button
                v-if="guiLock && canGui"
                class="collab-sm-btn danger"
                @click="releaseGuiLock"
              >
                Release
              </button>
              <button
                v-if="canIamAdmin"
                class="collab-sm-btn"
                @click="router.push(`/computer/${agent.id}/access`)"
              >
                IAM
              </button>
            </div>
          </div>

          <div class="collab-lock-body">
            <p class="collab-lock-hint">
              Advisory GUI locks prevent multiple agents or collaborators from moving the cursor simultaneously on this computer.
            </p>
            <div v-if="guiLock" class="collab-lock-meta">
              <span>Held by <strong>{{ guiLock.holderName }}</strong></span>
              <span v-if="guiLock.expiresAt">Expires {{ guiLock.expiresAt.slice(11, 19) }} UTC</span>
            </div>
          </div>
        </div>

        <!-- Terminal panel -->
        <div
          v-else-if="canExec"
          class="terminal-area"
          :class="'full-height'"
        >
          <TerminalPane
            ref="terminalPane"
            :hostname="agent.hostname"
            :port="agent.port"
            :container-name="agent.containerId || agent.name"
            :pending="!!agent.pending"
          />
        </div>
      </div>
    </div>
  </div>

  <!-- Not found -->
  <div v-else class="not-found">
    <p>Computer not found.</p>
    <button @click="router.push('/dashboard')">Back to Computers</button>
  </div>
</template>

<script setup>
// Individual computer view: curved VNC display on the left, resizable terminal/collab panel on the right.

import { ref, computed, nextTick, onBeforeUnmount, watch } from "vue";
import { useRouter } from "vue-router";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import {
  fetchPcLocksApi,
  acquirePcLockApi,
  releasePcLockApi,
} from "../helpers/fleetApi.js";
import ComputerDisplay from "../components/ComputerDisplay.vue";
import TerminalPane from "../components/TerminalPane.vue";
import NotificationBell from "../components/NotificationBell.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  ArrowLeft01Icon,
  Maximize01Icon,
  Calendar02Icon,
  TerminalIcon,
  ComputerIcon,
} from "@hugeicons/core-free-icons";

const props = defineProps({ id: String });
const router = useRouter();
const authStore = useAuthStore();
const containerStore = useContainerStore();
const agent = computed(() => containerStore.getContainer(props.id));
const parentWs = computed(() =>
  containerStore.getWorkspaceForContainer(props.id),
);
const isOwner = computed(() => authStore.isOwnerOf(agent.value));
const canGui = computed(() => authStore.hasPermission(agent.value, "pc:gui"));
const canExec = computed(() => authStore.hasPermission(agent.value, "pc:exec"));
const canLifecycle = computed(() =>
  authStore.hasPermission(agent.value, "pc:lifecycle"),
);
const canIamAdmin = computed(() =>
  authStore.hasPermission(agent.value, "pc:iam:admin"),
);
const handle = ref(null);

// --- Component refs ---
const computerDisplay = ref(null);
const terminalPane = ref(null);

// --- Panel sizes ---
function computeIdealTerminalWidth() {
  if (typeof window === "undefined") return 520;
  const dbW = agent.value?.width || 1024;
  const dbH = agent.value?.height || 768;
  // Match initial left pane width to the DB aspect ratio so the curved screen
  // fits naturally with minimal empty stage space on first open.
  const availStageH = Math.max(360, window.innerHeight - 128);
  const idealMonitorW = Math.round(availStageH * (dbW / dbH)) + 24;
  const remaining = window.innerWidth - idealMonitorW - 12;
  return Math.round(
    Math.max(300, Math.min(window.innerWidth * 0.55, remaining)),
  );
}

const terminalWidth = ref(computeIdealTerminalWidth());
const showTerminal = ref(canExec.value);
const showCollab = ref(false);
const guiLock = ref(null);
let collabPollTimer = null;

async function refreshCollab() {
  if (!agent.value) return;
  try {
    const locks = await fetchPcLocksApi(agent.value.hostname, agent.value.name);
    guiLock.value = (locks.locks || []).find((l) => l.resource === "gui") || null;
  } catch {
    // ignore transient poll errors
  }
}

function toggleCollab() {
  showCollab.value = !showCollab.value;
  if (showCollab.value) {
    showTerminal.value = false;
    refreshCollab();
    clearInterval(collabPollTimer);
    collabPollTimer = setInterval(refreshCollab, 4000);
  } else {
    clearInterval(collabPollTimer);
    collabPollTimer = null;
  }
  nextTick(() => computerDisplay.value?.rescale());
}

async function acquireGuiLock() {
  if (!agent.value) return;
  try {
    await acquirePcLockApi(agent.value.hostname, agent.value.name, "gui", 120);
    await refreshCollab();
  } catch (err) {
    alert(err.message);
  }
}

async function releaseGuiLock() {
  if (!agent.value) return;
  try {
    await releasePcLockApi(agent.value.hostname, agent.value.name, "gui");
    await refreshCollab();
  } catch (err) {
    alert(err.message);
  }
}

// -- Right panel drag resize (Pointer Capture + rAF batched) --
const draggingChat = ref(false);
let chatDragStart = { x: 0, w: 0 };
let dragRafId = null;
let pendingClientX = 0;

function startChatDrag(e) {
  if (agent.value?.type === "terminal") return;
  if (e.button !== undefined && e.button !== 0) return;
  e.preventDefault();
  draggingChat.value = true;
  chatDragStart = { x: e.clientX, w: terminalWidth.value };
  pendingClientX = e.clientX;
  document.body.style.cursor = "ew-resize";
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch (_) {}
}

function onChatDrag(e) {
  if (!draggingChat.value) return;
  pendingClientX = e.clientX;
  if (dragRafId !== null) return;
  dragRafId = requestAnimationFrame(() => {
    dragRafId = null;
    if (!draggingChat.value) return;
    const delta = chatDragStart.x - pendingClientX;
    terminalWidth.value = Math.round(
      Math.max(
        260,
        Math.min(window.innerWidth * 0.55, chatDragStart.w + delta),
      ),
    );
  });
}

function stopChatDrag(e) {
  if (!draggingChat.value) return;
  if (dragRafId !== null) {
    cancelAnimationFrame(dragRafId);
    dragRafId = null;
  }
  draggingChat.value = false;
  document.body.style.cursor = "";
  try {
    if (e?.currentTarget?.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  } catch (_) {}
  nextTick(() => {
    computerDisplay.value?.rescale();
    terminalPane.value?.fit();
  });
}

// --- Fullscreen ---
function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen();
  else document.exitFullscreen();
}

function onshowTerminalToggle() {
  nextTick(() => computerDisplay.value?.rescale());
}

function openViewMode() {
  window.open(`/computer/${agent.value.id}/view`, "_blank");
}

watch(showTerminal, (v) => {
  if (v) {
    showCollab.value = false;
    clearInterval(collabPollTimer);
    collabPollTimer = null;
  }
  onshowTerminalToggle();
});

function onContainerDeleted() {
  containerStore.removeContainer(props.id);
  router.push("/dashboard");
}

onBeforeUnmount(() => {
  clearInterval(collabPollTimer);
  if (dragRafId !== null) cancelAnimationFrame(dragRafId);
  document.body.style.cursor = "";
});
</script>

<style src="../assets/css/WorkspaceView.css" scoped></style>
<style scoped>
.collab-pane {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #0d0d0f;
  color: var(--text-body);
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
}
.collab-lock-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  background: #0a0a0b;
  gap: 8px;
}
.collab-lock-status {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
}
.collab-lock-label {
  color: var(--muted);
}
.collab-lock-status strong {
  color: var(--text-strong);
  font-weight: 600;
}
.collab-lock-actions {
  display: flex;
  gap: 6px;
}
.collab-sm-btn {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #d4d4d8;
  border-radius: 9999px;
  padding: 4px 11px;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}
.collab-sm-btn:hover {
  background: rgba(255, 255, 255, 0.09);
  border-color: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}
.collab-sm-btn.danger:hover {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.35);
  color: #fca5a5;
}
.collab-lock-body {
  padding: 16px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.collab-lock-hint {
  margin: 0;
  color: var(--text-body);
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
}
.collab-lock-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #131316;
  border: 1px solid rgba(255, 255, 255, 0.07);
  color: var(--text-body);
  font-size: var(--text-size-sm);
}
.collab-lock-meta strong {
  color: var(--text-heading);
  font-weight: 600;
}
</style>
