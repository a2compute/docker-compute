<template>
  <div ref="wrapperEl" class="mini-vnc-wrapper">
    <div ref="el" class="mini-vnc" />
    <Transition name="fade">
      <div v-if="!isConnected && !isPaused" class="booting-overlay">
        <BootingSpinner />
        <span class="booting-text">Booting PC...</span>
      </div>
    </Transition>
  </div>
</template>

<script setup>
// Read-only VNC thumbnail for fleet cards.
// Manages its own noVNC connection with auto-reconnect.
// Props: hostname, port, password, containerName

import { ref, onMounted, onBeforeUnmount, computed, watch } from "vue";
import BootingSpinner from "./BootingSpinner.vue";
import { resolveApiBase, resolveWsBase } from "../helpers/utils.js";
import { apiFetch, getBrowserSessionToken } from "../helpers/fleetApi.js";

let RFB = null;

const props = defineProps({
  hostname: { type: String, required: true },
  port: { type: Number, default: 0 },
  password: { type: String, default: "" },
  containerName: { type: String, default: "" },
});

const emit = defineEmits(["give-up"]);

const wrapperEl = ref(null);
const el = ref(null);
const isConnected = ref(false);
const isPaused = ref(false);
let rfb = null;
let retryTimer = null;
let intersectionObserver = null;
let isMounted = false;
let isPageVisible = typeof document !== "undefined" ? !document.hidden : true;
let isInViewport = true;
let retryCount = 0;
const MAX_RETRIES = 15;

function shouldStream() {
  return isMounted && isPageVisible && isInViewport;
}

const wsUrl = computed(() => {
  if (props.containerName) {
    const token = getBrowserSessionToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : "";
    return `${resolveWsBase(props.hostname)}/api/container/${encodeURIComponent(props.containerName)}/vnc${qs}`;
  }
  return `ws://${props.hostname || window.location.hostname}:${props.port}/websockify`;
});

async function loadRFB() {
  if (!RFB) {
    const mod = await import("@novnc/novnc/core/rfb.js");
    RFB = mod.default;
  }
}

async function checkPortHttp() {
  try {
    const res = await apiFetch(
      `${resolveApiBase(props.hostname)}/api/port-ready?port=${props.port}`,
    );
    const data = await res.json();
    return !!(data.success && data.ready);
  } catch (_) {
    // If API endpoint is unreachable or port 3000 is blocked, fallback to allowing direct WebSocket attempt
    return true;
  }
}

async function connect() {
  if (!shouldStream()) return;

  isPaused.value = false;
  cleanRfb();

  // Verify HTTP port if API is accessible, but proceed to WebSocket if API is down/firewalled
  const isPortReady = await checkPortHttp();
  if (!shouldStream()) return;

  if (!isPortReady) {
    scheduleRetry();
    return;
  }

  try {
    await loadRFB();
    if (!shouldStream() || !el.value) return;

    rfb = new RFB(el.value, wsUrl.value, {
      credentials: { password: props.password },
      wsProtocols: ["binary"],
    });
    rfb.viewOnly = true;
    rfb.scaleViewport = true;
    rfb.background = "transparent";
    rfb.qualityLevel = 2; // thumbnail preview: low JPEG quality saves TigerVNC CPU
    rfb.compressionLevel = 1; // fast zlib level to minimize server encoding overhead

    rfb.addEventListener("connect", onConnect);
    rfb.addEventListener("disconnect", onDisconnect);
    rfb.addEventListener("securityfailure", onError);
  } catch (_err) {
    scheduleRetry();
  }
}

function pauseStream() {
  isPaused.value = true;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  cleanRfb();
}

function syncStreamState() {
  if (shouldStream()) {
    isPaused.value = false;
    if (!rfb && !retryTimer) {
      retryCount = 0;
      connect();
    }
  } else {
    pauseStream();
  }
}

function onVisibilityChange() {
  isPageVisible = !document.hidden;
  syncStreamState();
}

function onConnect() {
  if (!isMounted) return;
  isConnected.value = true;
  retryCount = 0; // reset on successful connection
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function onDisconnect() {
  if (!shouldStream()) return;
  isConnected.value = false;
  cleanRfb();
  scheduleRetry();
}

function onError() {
  if (!shouldStream()) return;
  isConnected.value = false;
  cleanRfb();
  scheduleRetry();
}

function scheduleRetry() {
  if (!shouldStream() || retryTimer) return;
  retryCount++;
  if (retryCount >= MAX_RETRIES) {
    emit("give-up");
    return; // stop retrying — parent will show the stopped state
  }
  retryTimer = setTimeout(() => {
    retryTimer = null;
    connect();
  }, 1500);
}

function cleanRfb() {
  if (rfb) {
    const instance = rfb;
    rfb = null;
    try {
      instance.removeEventListener("connect", onConnect);
      instance.removeEventListener("disconnect", onDisconnect);
      instance.removeEventListener("securityfailure", onError);
      if (instance._rfbState && instance._rfbState !== "disconnected") {
        instance.disconnect();
      }
    } catch (_) {}
  }
}

function fullCleanup() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (intersectionObserver) {
    intersectionObserver.disconnect();
    intersectionObserver = null;
  }
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", onVisibilityChange);
  }
  cleanRfb();
}

watch(
  () => wsUrl.value,
  () => {
    if (shouldStream()) {
      isConnected.value = false;
      connect();
    }
  },
);

onMounted(() => {
  isMounted = true;
  isPageVisible = typeof document !== "undefined" ? !document.hidden : true;

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  if (typeof IntersectionObserver !== "undefined" && wrapperEl.value) {
    intersectionObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (visible !== isInViewport) {
          isInViewport = visible;
          syncStreamState();
        }
      },
      { rootMargin: "120px", threshold: 0.01 },
    );
    intersectionObserver.observe(wrapperEl.value);
  }

  if (shouldStream()) {
    connect();
  } else {
    isPaused.value = true;
  }
});

onBeforeUnmount(() => {
  isMounted = false;
  fullCleanup();
});
</script>

<style src="../assets/css/MiniVnc.css" scoped></style>
