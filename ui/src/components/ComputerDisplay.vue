<template>
  <div
    ref="displayRoot"
    class="computer-display"
    :class="{
      focused,
      readonly: readOnly,
      connecting: status === 'connecting',
      error: status === 'error',
    }"
  >
    <!-- Borderless stage + aspect-locked curved screen bezel -->
    <div ref="vncStage" class="vnc-stage" :class="{ kiosk }">
      <div
        class="vnc-frame"
        :class="{ kiosk }"
        :style="kiosk ? undefined : frameStyle"
      >
        <div ref="vncContainer" class="vnc-container" @mousedown="onFocus" />

        <!-- Status overlay (sits on top of canvas via z-index) -->
        <Transition name="fade">
          <div v-if="status !== 'connected'" class="status-overlay">
            <div class="status-inner">
              <BootingSpinner
                v-if="props.pending || status === 'connecting' || dockerLoading"
                class="status-spinner"
              />
              <div v-else-if="status === 'error'" class="status-icon error-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </div>
              <div v-else-if="status === 'disconnected'" class="status-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <rect x="6" y="4" width="4" height="16" />
                  <rect x="14" y="4" width="4" height="16" />
                </svg>
              </div>
              <p class="status-label">
                {{ dockerLoading ? dockerLoadingLabel : statusLabel }}
              </p>
              <p
                v-if="!props.pending && !dockerLoading && status === 'error'"
                class="status-detail"
              >
                {{ errorMessage }}
              </p>
              <button
                v-if="
                  !props.pending &&
                  !dockerLoading &&
                  (status === 'error' || status === 'disconnected')
                "
                class="reconnect-btn"
                @click.stop="reconnectWithDocker"
              >
                Reconnect
              </button>
            </div>
          </div>
        </Transition>
      </div>
    </div>

    <!-- Bottom bar: mature pill controls -->
    <div class="display-controls" v-if="!kiosk && status === 'connected'">
      <div class="ctrl-group">
        <button
          v-if="canControl"
          class="ctrl-btn"
          :class="{ active: !readOnlyLocal }"
          @click.stop="toggleInteractive"
          :title="readOnlyLocal ? 'Enable interaction' : 'Switch to watch-only mode'"
        >
          <span class="ctrl-mode-dot" :class="{ on: !readOnlyLocal }" />
          <span>{{ readOnlyLocal ? "Watch" : "Control" }}</span>
        </button>
        <span v-else class="ctrl-btn static">
          <span>Watch Only</span>
        </span>
        <button
          v-if="canControl"
          class="ctrl-btn"
          @click.stop="sendCtrlAltDel"
          title="Send Ctrl+Alt+Del"
        >
          <span>CAD</span>
        </button>
        <button
          v-if="canControl"
          class="ctrl-btn"
          @click.stop="manualPaste"
          title="Paste host clipboard into VNC (or press Ctrl+V)"
        >
          <HugeiconsIcon :icon="Copy01Icon" :size="12" />
          <span>Paste</span>
        </button>
        <button
          v-if="audioPort"
          class="ctrl-btn"
          :class="{ 'is-subtle-active': !audioMuted }"
          @click.stop="toggleMute"
          :title="audioMuted ? 'Unmute audio' : 'Mute audio'"
        >
          <span>{{ audioMuted ? "Unmute" : "Mute" }}</span>
        </button>
      </div>

      <div class="ctrl-group right">
        <span class="ctrl-res-pill" title="Fixed VM display geometry">
          {{ activeResLabel }}
        </span>
        <button
          v-if="canLifecycle"
          class="ctrl-btn danger"
          @click.stop="disconnectWithDocker"
          title="Pause container & disconnect"
        >
          <span>Disconnect</span>
        </button>
        <div v-if="isOwner || canLifecycle" class="ctrl-more-wrap">
          <button
            class="ctrl-btn menu-trigger"
            :class="{ open: showCtrlMenu }"
            @click.stop="showCtrlMenu = !showCtrlMenu"
            title="More actions"
          >
            <span>Menu</span>
            <svg
              class="ctrl-chevron"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          <Transition name="ctrl-menu-fade">
            <div v-if="showCtrlMenu" class="ctrl-dropdown" @click.stop>
              <button class="ctrl-drop-item" @click="menuUsage">
                <HugeiconsIcon :icon="Analytics01Icon" :size="13" />
                Usage
              </button>
              <div v-if="canLifecycle" class="ctrl-drop-sep" />
              <button v-if="canLifecycle" class="ctrl-drop-item" @click="menuStart">
                <HugeiconsIcon :icon="PlayIcon" :size="13" />
                Start
              </button>
              <button v-if="canLifecycle" class="ctrl-drop-item" @click="menuStop">
                <HugeiconsIcon :icon="StopIcon" :size="13" />
                Stop
              </button>
              <button v-if="canLifecycle" class="ctrl-drop-item" @click="menuRestart">
                <HugeiconsIcon :icon="Refresh01Icon" :size="13" />
                Restart
              </button>
              <button v-if="isOwner" class="ctrl-drop-item" @click="menuClone">
                <HugeiconsIcon :icon="Copy01Icon" :size="13" />
                Clone
              </button>
              <div v-if="isOwner" class="ctrl-drop-sep" />
              <button v-if="isOwner" class="ctrl-drop-item danger" @click="menuDelete">
                <HugeiconsIcon :icon="Delete01Icon" :size="13" />
                Delete
              </button>
            </div>
          </Transition>
        </div>
      </div>
      <div
        v-if="showCtrlMenu"
        class="ctrl-menu-backdrop"
        @click="showCtrlMenu = false"
      />
    </div>
  </div>
</template>

<script setup>
// Full noVNC-based VNC display with status overlay, docker pause/resume, and resize support.
// Props: hostname, port, password, name, containerName, readOnly, wsPath, pending, type
// Emits: connect, disconnect, error, ready({ reconnect, disconnect, sendCtrlAltDel, sendClipboard })
// Exposes: rescale() - triggers noVNC to recalculate its CSS scale after layout changes

import {
  ref,
  computed,
  watch,
  onMounted,
  onBeforeUnmount,
  nextTick,
} from "vue";
import BootingSpinner from "./BootingSpinner.vue";
import { resolveApiBase, resolveWsBase } from "../helpers/utils.js";
import {
  apiFetch,
  authHeaders,
  getBrowserSessionToken,
} from "../helpers/fleetApi.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useConfirm } from "../helpers/useConfirm.js";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  PlayIcon,
  StopIcon,
  Refresh01Icon,
  Copy01Icon,
  Delete01Icon,
  Analytics01Icon,
} from "@hugeicons/core-free-icons";
import { useRouter } from "vue-router";

const router = useRouter();
const toastStore = useToastStore();
const { show: confirmDialog } = useConfirm();

let RFB = null;

const props = defineProps({
  hostname: { type: String, required: true },
  port: { type: Number, required: true },
  password: { type: String, default: "" },
  name: { type: String, default: "Agent" },
  containerName: { type: String, default: "" }, // Docker container name/id for pause/start
  readOnly: { type: Boolean, default: false },
  canControl: { type: Boolean, default: true },
  canLifecycle: { type: Boolean, default: true },
  isOwner: { type: Boolean, default: true },
  wsPath: { type: String, default: "" },
  pending: { type: Boolean, default: false },
  type: { type: String, default: "desktop" },
  kiosk: { type: Boolean, default: false },
  audioPort: { type: Number, default: null },
  agentId: { type: String, default: "" },
  width: { type: Number, default: 1024 },
  height: { type: Number, default: 768 },
});

const API_BASE = computed(() => resolveApiBase(props.hostname));

// effectiveHost is used for direct container WebSocket connections (VNC + audio),
// which bypass the API and connect straight to the container's hostname:port.
const effectiveHost = computed(
  () =>
    props.hostname ||
    (typeof window !== "undefined" ? window.location.hostname : "localhost"),
);

// Safe JSON parser: prevents "Unexpected token '<'" when API is down or returns HTML
async function safeJson(res) {
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("application/json")) {
    const text = await res.text();
    throw new Error(
      `API returned non-JSON (HTTP ${res.status}): ${text.slice(0, 120)}`,
    );
  }
  return res.json();
}

const emit = defineEmits(["connect", "disconnect", "error", "ready", "delete"]);

const displayRoot = ref(null);
const vncStage = ref(null);
const vncContainer = ref(null);
const status = ref("disconnected");
const focused = ref(false);
const errorMessage = ref("");
const readOnlyLocal = ref(props.readOnly);
const vncSize = ref({ w: 0, h: 0 });
const frameDim = ref({ w: 0, h: 0 });
const dockerLoading = ref(false);
const dockerLoadingLabel = ref("");

let rfb = null;
let resizeObserver = null;
let scaleRafId = null;

// Active fixed resolution: prefer live framebuffer dimensions once connected,
// falling back to the backend DB creation geometry before VNC connects.
const activeWidth = computed(() => vncSize.value.w || props.width || 1024);
const activeHeight = computed(() => vncSize.value.h || props.height || 768);
const activeResLabel = computed(
  () => `${activeWidth.value} × ${activeHeight.value}`,
);

const frameStyle = computed(() => {
  if (!frameDim.value.w || !frameDim.value.h) {
    return { width: "100%", height: "100%" };
  }
  return {
    width: `${frameDim.value.w}px`,
    height: `${frameDim.value.h}px`,
  };
});

function recomputeFrameSize() {
  if (props.kiosk || !vncStage.value) return;
  const stageW = vncStage.value.clientWidth;
  const stageH = vncStage.value.clientHeight;
  if (!stageW || !stageH) return;

  const aspect = activeWidth.value / activeHeight.value;
  let fitW = stageW;
  let fitH = fitW / aspect;
  if (fitH > stageH) {
    fitH = stageH;
    fitW = fitH * aspect;
  }
  const w = Math.max(160, Math.floor(fitW));
  const h = Math.max(120, Math.floor(fitH));
  if (frameDim.value.w !== w || frameDim.value.h !== h) {
    frameDim.value = { w, h };
  }
}

// --- Audio state ---
const audioMuted = ref(false);
const showCtrlMenu = ref(false);
let audioCtx = null;
let gainNode = null;
let audioWs = null;
let nextAudioTime = 0;

const statusLabel = computed(() => {
  if (props.pending) return "PC booting. Not ready yet.";
  return (
    {
      connecting: "Connecting...",
      connected: "Connected",
      disconnected: "Disconnected",
      error: "Connection failed",
    }[status.value] ?? status.value
  );
});

const wsUrl = computed(() => {
  if (props.wsPath) return props.wsPath;
  const identifier = props.containerName || props.name;
  if (identifier) {
    const token = getBrowserSessionToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : "";
    return `${resolveWsBase(props.hostname)}/api/container/${encodeURIComponent(identifier)}/vnc${qs}`;
  }
  return `ws://${effectiveHost.value}:${props.port}/websockify`;
});

async function loadRFB() {
  if (RFB) return;
  const mod = await import("@novnc/novnc/core/rfb.js");
  RFB = mod.default;
}

async function connect() {
  if (props.type === "terminal") return;
  if (rfb) disconnectRfb();
  status.value = "connecting";
  errorMessage.value = "";

  try {
    await loadRFB();
    await nextTick();

    rfb = new RFB(vncContainer.value, wsUrl.value, {
      credentials: { password: props.password },
      wsProtocols: ["binary"],
    });

    // scaleViewport = true scales the fixed VM framebuffer cleanly into the
    // aspect-locked curved frame. resizeSession MUST stay false so the PC
    // strictly preserves its DB creation geometry for AI agents & multi-user views.
    rfb.scaleViewport = true;
    rfb.resizeSession = false;
    rfb.viewOnly = readOnlyLocal.value;
    rfb.background = "#09090b";
    rfb.qualityLevel = 5; // slightly lower JPEG quality → less server CPU per frame
    rfb.compressionLevel = 1; // less zlib compression → less server CPU, acceptable bandwidth trade-off

    rfb.addEventListener("connect", onConnect);
    rfb.addEventListener("disconnect", onDisconnect);
    rfb.addEventListener("desktopname", onDesktopName);
    rfb.addEventListener("credentialsrequired", onCredentialsRequired);
    rfb.addEventListener("securityfailure", onSecurityFailure);
    rfb.addEventListener("clipboard", onRemoteClipboard);

    // Watch the container size and tell noVNC to rescale whenever it changes
    startResizeObserver();

    emit("ready", {
      reconnect: connect,
      disconnect: () => disconnectRfb(),
      sendCtrlAltDel: () => rfb?.sendCtrlAltDel(),
      sendClipboard: (text) => rfb?.clipboardPasteFrom(text),
    });
  } catch (err) {
    status.value = "error";
    errorMessage.value = err.message || "Failed to initialise VNC client";
    emit("error", err);
  }
}

function disconnectRfb() {
  stopResizeObserver();
  stopAudio();
  if (rfb) {
    rfb.removeEventListener("connect", onConnect);
    rfb.removeEventListener("disconnect", onDisconnect);
    rfb.removeEventListener("desktopname", onDesktopName);
    rfb.removeEventListener("credentialsrequired", onCredentialsRequired);
    rfb.removeEventListener("securityfailure", onSecurityFailure);
    rfb.removeEventListener("clipboard", onRemoteClipboard);
    rfb.disconnect();
    rfb = null;
  }
}

// ResizeObserver: observes the outer stage so the curved bezel stays tightly
// shrink-wrapped to the PC's exact fixed aspect ratio and noVNC scales at 60fps.
function startResizeObserver() {
  stopResizeObserver();
  const target = vncStage.value || vncContainer.value;
  if (!target) return;
  recomputeFrameSize();
  resizeObserver = new ResizeObserver(() => {
    if (scaleRafId !== null) return;
    scaleRafId = requestAnimationFrame(() => {
      scaleRafId = null;
      recomputeFrameSize();
      nextTick(() => {
        if (rfb && status.value === "connected") {
          rfb.scaleViewport = true;
        }
      });
    });
  });
  resizeObserver.observe(target);
}

function stopResizeObserver() {
  if (scaleRafId !== null) {
    cancelAnimationFrame(scaleRafId);
    scaleRafId = null;
  }
  resizeObserver?.disconnect();
  resizeObserver = null;
}

function onConnect() {
  status.value = "connected";
  // Read the VNC desktop resolution once connected and fit bezel to exact aspect ratio
  if (rfb) {
    const { width, height } =
      rfb._fbWidth !== undefined
        ? { width: rfb._fbWidth, height: rfb._fbHeight }
        : { width: 0, height: 0 };
    vncSize.value = { w: width, h: height };
  }
  nextTick(() => {
    recomputeFrameSize();
    if (rfb) rfb.scaleViewport = true;
  });
  emit("connect");
  startAudio();
}

function startAudio() {
  if (!props.audioPort) return;
  audioCtx = new AudioContext({ sampleRate: 22050 });
  gainNode = audioCtx.createGain();
  gainNode.gain.value = audioMuted.value ? 0 : 1;
  gainNode.connect(audioCtx.destination);
  nextAudioTime = audioCtx.currentTime;

  const identifier = props.containerName || props.name;
  const token = getBrowserSessionToken();
  const qs = token ? `?token=${encodeURIComponent(token)}` : "";
  const audioUrl = identifier
    ? `${resolveWsBase(props.hostname)}/api/container/${encodeURIComponent(identifier)}/audio${qs}`
    : `ws://${effectiveHost.value}:${props.audioPort}`;

  audioWs = new WebSocket(audioUrl);
  audioWs.binaryType = "arraybuffer";
  audioWs.onmessage = ({ data }) => {
    if (!audioCtx || !gainNode) return;
    const samples = new Int16Array(data);
    const buf = audioCtx.createBuffer(1, samples.length, 22050);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < samples.length; i++) ch[i] = samples[i] / 32768;
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(gainNode);
    const now = audioCtx.currentTime;
    const t = Math.max(nextAudioTime, now + 0.05);
    src.start(t);
    nextAudioTime = t + buf.duration;
  };
  audioWs.onerror = () => {};
}

function stopAudio() {
  if (audioWs) {
    audioWs.close();
    audioWs = null;
  }
  if (audioCtx) {
    audioCtx.close();
    audioCtx = null;
  }
  gainNode = null;
  nextAudioTime = 0;
}

function toggleMute() {
  audioMuted.value = !audioMuted.value;
  if (gainNode) gainNode.gain.value = audioMuted.value ? 0 : 1;
}

// --- Control bar "..." menu actions ---

function menuUsage() {
  showCtrlMenu.value = false;
  const id = props.agentId || props.containerName || props.name;
  if (id) router.push(`/computer/${id}/usage`);
}

async function menuStart() {
  showCtrlMenu.value = false;
  reconnectWithDocker();
}

async function menuStop() {
  showCtrlMenu.value = false;
  const identifier = props.containerName || props.name;
  disconnect();
  if (!identifier) return;
  toastStore.add({
    id: `toast-stop-${props.name}`,
    title: `Stopping ${props.name}...`,
    type: "pending",
    duration: 20000,
  });
  try {
    await fetch(`${API_BASE.value}/api/container/${identifier}/stop`, {
      method: "POST",
      headers: authHeaders(),
    });
  } catch (err) {
    console.warn("[ComputerDisplay] Stop failed:", err.message);
    toastStore.update(`toast-stop-${props.name}`, {
      title: `Failed to stop ${props.name}`,
      type: "error",
      duration: 4000,
    });
  }
}

async function menuRestart() {
  showCtrlMenu.value = false;
  const identifier = props.containerName || props.name;
  if (!identifier) {
    disconnect();
    return;
  }
  disconnect();
  dockerLoading.value = true;
  dockerLoadingLabel.value = "Restarting...";
  status.value = "connecting";
  toastStore.add({
    id: `toast-restart-${props.name}`,
    title: `Restarting ${props.name}...`,
    type: "pending",
    duration: 20000,
  });
  try {
    await fetch(`${API_BASE.value}/api/container/${identifier}/restart`, {
      method: "POST",
      headers: authHeaders(),
    });
    dockerLoadingLabel.value = "Waiting for VNC...";
    const ready = await pollUntilReady(identifier);
    if (!ready) throw new Error("Timed out waiting for VNC after restart");
  } catch (err) {
    dockerLoading.value = false;
    status.value = "error";
    errorMessage.value = err.message;
    toastStore.update(`toast-restart-${props.name}`, {
      title: `Failed to restart ${props.name}`,
      type: "error",
      duration: 4000,
    });
    return;
  }
  dockerLoading.value = false;
  connect();
  // Toast completion arrives via WebSocket container:updated { action: "restarted" }
}

async function menuClone() {
  showCtrlMenu.value = false;
  const identifier = props.containerName || props.name;
  if (!identifier) return;
  try {
    await fetch(`${API_BASE.value}/api/container/clone`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        source: identifier,
        name: props.name,
        modelType: props.type,
      }),
    });
  } catch (err) {
    console.warn("[ComputerDisplay] Clone failed:", err.message);
  }
}

async function menuDelete() {
  showCtrlMenu.value = false;
  const identifier = props.containerName || props.name;
  if (!identifier) return;
  if (
    !(await confirmDialog({
      title: "Delete computer",
      message: `"${props.name}" will be permanently deleted. This cannot be undone.`,
      confirmLabel: "Delete",
    }))
  )
    return;
  toastStore.add({
    id: `toast-delete-${props.name}`,
    title: `Deleting ${props.name}...`,
    type: "pending",
    duration: 20000,
  });
  try {
    await fetch(`${API_BASE.value}/api/container/${identifier}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
  } catch (err) {
    console.warn("[ComputerDisplay] Delete failed:", err.message);
    toastStore.update(`toast-delete-${props.name}`, {
      title: `Failed to delete ${props.name}`,
      type: "error",
      duration: 4000,
    });
    return;
  }
  emit("delete");
  // Toast completion handled by container:deleted WebSocket event in App.vue
}

function onDisconnect(e) {
  rfb = null;
  stopResizeObserver();
  vncSize.value = { w: 0, h: 0 };
  if (e.detail?.clean) {
    status.value = "disconnected";
    emit("disconnect");
  } else {
    status.value = "error";
    errorMessage.value = "Lost connection unexpectedly";
    emit("error", new Error(errorMessage.value));
  }
}

function onDesktopName(_e) {
  // noVNC fires this after the framebuffer size is known - safe to read resolution
  if (rfb) {
    try {
      const canvas = vncContainer.value?.querySelector("canvas");
      if (canvas) {
        vncSize.value = { w: canvas.width, h: canvas.height };
        nextTick(() => {
          recomputeFrameSize();
          if (rfb) rfb.scaleViewport = true;
        });
      }
    } catch {}
  }
}

function onCredentialsRequired() {
  status.value = "error";
  errorMessage.value = "Authentication failed - check password";
}

function onSecurityFailure(e) {
  status.value = "error";
  errorMessage.value = `Security failure: ${e.detail?.reason ?? "unknown"}`;
}

function toggleInteractive() {
  readOnlyLocal.value = !readOnlyLocal.value;
  if (rfb) rfb.viewOnly = readOnlyLocal.value;
}

function sendCtrlAltDel() {
  rfb?.sendCtrlAltDel();
}

function disconnect() {
  disconnectRfb();
  status.value = "disconnected";
  emit("disconnect");
}

// Docker-aware disconnect: disconnect VNC then pause the container
async function disconnectWithDocker() {
  const identifier = props.containerName || props.name;
  console.log(
    "[ComputerDisplay] disconnectWithDocker - identifier:",
    identifier,
  );

  if (!identifier) {
    disconnect();
    return;
  }

  // Disconnect VNC first so the user immediately sees the overlay
  disconnect();

  try {
    const res = await fetch(
      `${API_BASE.value}/api/container/${identifier}/pause`,
      { method: "POST", headers: authHeaders() },
    );
    const data = await safeJson(res);
    if (data.success) {
      console.log("[ComputerDisplay] Container paused successfully");
    } else {
      console.warn("[ComputerDisplay] Pause returned failure:", data.error);
    }
  } catch (err) {
    console.warn("[ComputerDisplay] Could not pause container:", err.message);
  }
}

// Docker-aware reconnect: unpause or start the container, poll until port is ready, then connect VNC
async function reconnectWithDocker() {
  const identifier = props.containerName || props.name;
  console.log(
    "[ComputerDisplay] reconnectWithDocker - identifier:",
    identifier,
  );

  if (!identifier) {
    connect();
    return;
  }

  dockerLoading.value = true;
  dockerLoadingLabel.value = "Starting container...";
  status.value = "connecting";
  errorMessage.value = "";
  toastStore.add({
    id: `toast-start-${props.name}`,
    title: `Starting ${props.name}...`,
    type: "pending",
    duration: 20000,
  });

  try {
    // 1. Unpause or start the container
    const res = await fetch(
      `${API_BASE.value}/api/container/${identifier}/unpause`,
      { method: "POST", headers: authHeaders() },
    );
    const data = await safeJson(res);
    if (!data.success)
      throw new Error(data.error || "Failed to resume container");
    console.log("[ComputerDisplay] Container resumed:", data.message);

    // 2. Poll until the VNC port is accepting connections
    dockerLoadingLabel.value = "Waiting for VNC...";
    const portReady = await pollUntilReady(identifier);
    if (!portReady) throw new Error("Timed out waiting for VNC port");
  } catch (err) {
    dockerLoading.value = false;
    status.value = "error";
    errorMessage.value = err.message;
    console.error("[ComputerDisplay] reconnectWithDocker failed:", err.message);
    toastStore.update(`toast-start-${props.name}`, {
      title: `Failed to start ${props.name}`,
      type: "error",
      duration: 4000,
    });
    emit("error", err);
    return;
  }

  dockerLoading.value = false;
  // 3. Now connect VNC
  connect();
}

// Poll /api/container/:id/ready until ready or timeout (~60 s)
function pollUntilReady(identifier, timeoutMs = 60000, intervalMs = 2000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = async () => {
      try {
        const res = await apiFetch(
          `${API_BASE.value}/api/container/${identifier}/ready?port=${props.port}`,
        );
        const data = await safeJson(res);
        if (data.ready) {
          resolve(true);
          return;
        }
      } catch (e) {
        console.warn("[ComputerDisplay] pollUntilReady tick error:", e.message);
      }
      if (Date.now() - start > timeoutMs) {
        resolve(false);
        return;
      }
      setTimeout(tick, intervalMs);
    };
    tick();
  });
}

function onFocus() {
  focused.value = true;
  vncContainer.value?.querySelector("canvas")?.focus();
}

watch(
  () => props.readOnly,
  (v) => {
    readOnlyLocal.value = v;
    if (rfb) rfb.viewOnly = v;
  },
);

watch(
  [() => props.width, () => props.height],
  () => {
    recomputeFrameSize();
  },
);

watch(
  () => props.pending,
  (isPending) => {
    if (!isPending) {
      connect();
    }
  },
);

// Exposed so parent can force a client-side bezel & canvas rescale after layout changes
function rescale() {
  recomputeFrameSize();
  nextTick(() => {
    if (rfb && status.value === "connected") {
      rfb.scaleViewport = true;
    }
  });
}

// --- Clipboard sync ---

// VNC -> Host: when the remote copies text, write it to the browser clipboard.
function onRemoteClipboard(e) {
  const text = e.detail?.text;
  if (text && navigator.clipboard) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
}

// Host -> VNC paste uses a hidden off-screen textarea as a clipboard bridge.
// Browsers only fire the `paste` event on editable elements — the VNC canvas is
// not editable, so a document-level paste listener never fires when the canvas
// has focus. Instead we intercept Ctrl+V in the capture phase, instantly redirect
// focus to a hidden textarea, let the browser paste into it, then forward the
// text to the VNC via clipboardPasteFrom before restoring canvas focus.
let pasteCapture = null;

function setupPasteCapture() {
  pasteCapture = document.createElement("textarea");
  pasteCapture.setAttribute("aria-hidden", "true");
  pasteCapture.setAttribute("tabindex", "-1");
  pasteCapture.style.cssText =
    "position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;";
  pasteCapture.addEventListener("paste", () => {
    // Wait one tick for the browser to write the pasted content into the textarea
    setTimeout(() => {
      const text = pasteCapture.value;
      if (text && rfb && status.value === "connected" && !readOnlyLocal.value) {
        rfb.clipboardPasteFrom(text);
      }
      pasteCapture.value = "";
      vncContainer.value?.querySelector("canvas")?.focus();
    }, 0);
  });
  document.body.appendChild(pasteCapture);
}

function teardownPasteCapture() {
  if (pasteCapture) {
    document.body.removeChild(pasteCapture);
    pasteCapture = null;
  }
}

// Intercept Ctrl+V / Cmd+V before noVNC's canvas listener (capture phase).
// Redirects focus to the hidden textarea so the browser's default paste action
// lands there instead of forwarding raw keystrokes to the remote.
function onKeyDownCapture(e) {
  if (
    !focused.value ||
    !rfb ||
    status.value !== "connected" ||
    readOnlyLocal.value
  )
    return;
  if ((e.ctrlKey || e.metaKey) && e.key === "v") {
    e.stopPropagation(); // stop noVNC from seeing Ctrl+V
    if (pasteCapture) {
      pasteCapture.value = "";
      pasteCapture.focus();
      // No preventDefault() — browser's default paste action now targets pasteCapture
    }
  }
}

// Manual fallback button: reads host clipboard via Clipboard API and pastes into VNC.
// Useful if Ctrl+V interception fails or clipboard-read permission is pre-granted.
async function manualPaste() {
  if (!rfb || status.value !== "connected") return;
  try {
    const text = await navigator.clipboard.readText();
    if (text) rfb.clipboardPasteFrom(text);
  } catch {
    // Permission denied — silent fail; Ctrl+V via the textarea bridge still works.
  }
}

defineExpose({ rescale });

onMounted(() => {
  setupPasteCapture();
  recomputeFrameSize();
  startResizeObserver();
  if (displayRoot.value) {
    displayRoot.value.addEventListener("keydown", onKeyDownCapture, true);
  }
  if (!props.pending && props.type !== "terminal") {
    connect();
  }
});

onBeforeUnmount(() => {
  teardownPasteCapture();
  if (displayRoot.value) {
    displayRoot.value.removeEventListener("keydown", onKeyDownCapture, true);
  }
  disconnectRfb();
});
</script>

<style src="../assets/css/ComputerDisplay.css" scoped></style>
