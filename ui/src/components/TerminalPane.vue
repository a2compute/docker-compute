<template>
  <div class="terminal-pane">
    <!-- Tab bar -->
    <div class="term-tabbar">
      <div
        v-for="(tab, i) in tabs"
        :key="tab.id"
        class="term-tab"
        :class="{ active: activeTab === i }"
        @click="switchTab(i)"
      >
        <span class="tab-dot" :class="tab.status" />
        Terminal {{ i + 1 }}
        <button
          class="tab-close"
          @click.stop="closeTab(i)"
          v-if="tabs.length > 1"
          title="Close tab"
        >
          <svg
            width="10"
            height="10"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
      <button class="tab-add" @click="addTab">+</button>
    </div>

    <!-- One persistent div per tab - v-show keeps xterm alive when switching -->
    <div class="term-body">
      <div
        v-for="(tab, i) in tabs"
        :key="tab.id"
        v-show="activeTab === i"
        :ref="
          (el) => {
            if (el) termEls[i] = el;
          }
        "
        class="term-inner"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from "vue";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { resolveWsBase } from "../helpers/utils.js";
import { getBrowserSessionToken } from "../helpers/fleetApi.js";

const props = defineProps({
  hostname: { type: String, required: true },
  port: { type: Number, required: true },
  containerName: { type: String, default: "" },
  pending: { type: Boolean, default: false },
});

const tabs = ref([{ id: 1, status: "connecting" }]);
const activeTab = ref(0);
const termEls = ref([]); // one DOM element per tab (populated by :ref callback)

// Per-tab state kept in a plain array (not reactive - xterm/ws objects aren't reactive-safe)
// states[i] = { term, fitAddon, ws, ro } | null
const states = [];
let tabIdCtr = 2;

function wsUrl() {
  if (props.containerName) {
    const token = getBrowserSessionToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : "";
    return `${resolveWsBase(props.hostname)}/api/container/${encodeURIComponent(props.containerName)}/ssh${qs}`;
  }
  const host =
    props.hostname ||
    (typeof window !== "undefined" ? window.location.hostname : "localhost");
  const offset = Math.max(0, props.port - 6080);
  return `ws://${host}:${7080 + offset}/ws`;
}

// --- Init one tab ---
function initTab(i) {
  const el = termEls.value[i];
  if (!el) return;

  // Clean up anything already there
  _destroy(i);
  tabs.value[i].status = "connecting";

  // --- xterm ---
  const term = new Terminal({
    cursorBlink: true,
    allowTransparency: true,
    scrollback: 5000,
    fontFamily: "'IBM Plex Mono','Fira Code','Cascadia Code',monospace",
    fontSize: 13,
    lineHeight: 1.45,
    theme: {
      background: "#0d0d0d",
      foreground: "#e4e4e7",
      cursor: "#f4f4f5",
      cursorAccent: "#0d0d0d",
      selectionBackground: "rgba(96, 165, 250, 0.28)",
      black: "#27272a",
      brightBlack: "#71717a",
      red: "#f87171",
      brightRed: "#fca5a5",
      green: "#4ade80",
      brightGreen: "#86efac",
      yellow: "#facc15",
      brightYellow: "#fde047",
      blue: "#60a5fa",
      brightBlue: "#93c5fd",
      magenta: "#c084fc",
      brightMagenta: "#d8b4fe",
      cyan: "#22d3ee",
      brightCyan: "#67e8f9",
      white: "#d4d4d8",
      brightWhite: "#ffffff",
    },
  });

  const fitAddon = new FitAddon();
  term.loadAddon(fitAddon);
  term.open(el);
  nextTick(() => {
    fitAddon.fit();
    term.focus();
  });

  let fitTimer = null;
  let resizeWsTimer = null;

  const ro = new ResizeObserver(() => {
    // Skip when the element is hidden (v-show sets display:none -> size 0).
    // Without this guard, fit() would resize the terminal to ~1x1 and wipe content.
    if (!el.offsetWidth || !el.offsetHeight) return;
    // Debounce fitAddon.fit() so rapid split-pane drags stay 60fps without
    // xterm buffer reflow stalls on every pixel.
    clearTimeout(fitTimer);
    fitTimer = setTimeout(() => {
      if (!el.offsetWidth || !el.offsetHeight) return;
      try {
        fitAddon.fit();
      } catch (_) {}
    }, 80);
  });
  ro.observe(el);

  // --- WebSocket ---
  let ws;
  const tabId = tabs.value[i].id;
  const getIdx = () => tabs.value.findIndex((t) => t.id === tabId);

  try {
    ws = new WebSocket(wsUrl(), ["tty"]);
    ws.binaryType = "arraybuffer";
  } catch (e) {
    const idx = getIdx();
    if (idx !== -1) {
      tabs.value[idx].status = "error";
      term.writeln(`\r\n\x1b[31mFailed to open WebSocket: ${e.message}\x1b[0m`);
      term.writeln("\x1b[33mPress any key to reconnect...\x1b[0m");
    }
    states[i] = { term, fitAddon, ws: null, ro };
    return;
  }

  const timeout = setTimeout(() => {
    const idx = getIdx();
    if (idx === -1) return;
    if (ws && ws.readyState !== WebSocket.OPEN) {
      tabs.value[idx].status = "error";
      term.writeln("\r\n\x1b[31mConnection timed out\x1b[0m");
      ws.close();
    }
  }, 5000);

  ws.onopen = () => {
    const idx = getIdx();
    if (idx === -1) return;
    clearTimeout(timeout);
    tabs.value[idx].status = "connected";
    _sendResize(ws, term);
  };

  ws.onmessage = (e) => {
    if (e.data instanceof ArrayBuffer) {
      const arr = new Uint8Array(e.data);
      if (arr[0] === 0x30)
        term.write(arr.slice(1)); // '0' binary
      else if (arr[0] === 0x32) _sendResize(ws, term); // '2' prefs
    } else {
      const type = e.data[0],
        payload = e.data.slice(1);
      if (type === "0") term.write(payload);
      else if (type === "2") _sendResize(ws, term);
    }
  };

  ws.onerror = () => {
    const idx = getIdx();
    if (idx === -1) return;
    clearTimeout(timeout);
    tabs.value[idx].status = "error";
  };

  ws.onclose = (ev) => {
    const idx = getIdx();
    if (idx === -1) return;
    clearTimeout(timeout);
    tabs.value[idx].status = "error";
    term.writeln(`\r\n\x1b[31m● Connection closed (${ev.code})\x1b[0m`);
    term.writeln("\x1b[33mPress any key to reconnect...\x1b[0m");
  };

  term.onData((data) => {
    const idx = getIdx();
    if (idx === -1) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send("0" + data);
    } else if (tabs.value[idx] && tabs.value[idx].status === "error") {
      initTab(idx);
    }
  });

  term.onResize(() => {
    clearTimeout(resizeWsTimer);
    resizeWsTimer = setTimeout(() => _sendResize(ws, term), 60);
  });

  states[i] = {
    term,
    fitAddon,
    ws,
    ro,
    clearTimers: () => {
      clearTimeout(fitTimer);
      clearTimeout(resizeWsTimer);
    },
  };
}

function _sendResize(ws, term) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send("1" + JSON.stringify({ columns: term.cols, rows: term.rows }));
}

// --- Destroy one tab's state (without touching the tabs array) ---
function _destroy(i) {
  const s = states[i];
  if (!s) return;
  try {
    s.clearTimers?.();
  } catch (_) {}
  try {
    s.ws?.close();
  } catch (_) {}
  try {
    s.term?.dispose();
  } catch (_) {}
  s.ro?.disconnect();
  states[i] = null;
}

// --- Tab management ---
function addTab() {
  tabs.value.push({ id: tabIdCtr++, status: "connecting" });
  activeTab.value = tabs.value.length - 1;
  // Wait for v-show to mount the new div before initialising xterm inside it
  nextTick(() => initTab(activeTab.value));
}

function switchTab(i) {
  if (i === activeTab.value) return;
  activeTab.value = i;
  nextTick(() => {
    if (!states[i]) {
      // Tab exists but was never initialised (shouldn't normally happen)
      initTab(i);
    } else {
      // Just re-fit - the terminal and WebSocket are still alive
      try {
        states[i].fitAddon.fit();
      } catch (_) {}
    }
  });
}

function closeTab(i) {
  _destroy(i);
  tabs.value.splice(i, 1);
  states.splice(i, 1);
  termEls.value.splice(i, 1);
  activeTab.value = Math.min(activeTab.value, tabs.value.length - 1);
}

// --- Lifecycle ---
watch(
  () => props.pending,
  (isPending) => {
    if (!isPending) {
      initTab(activeTab.value);
    }
  },
);

onMounted(() => {
  if (!props.pending) {
    nextTick(() => initTab(0));
  } else {
    tabs.value[0].status = "connecting";
  }
});

onBeforeUnmount(() => {
  tabs.value.forEach((_, i) => _destroy(i));
});

// Expose fit() so WorkspaceView can call it during resize drags
defineExpose({
  fit: () => {
    const s = states[activeTab.value];
    if (s)
      try {
        s.fitAddon.fit();
      } catch (_) {}
  },
});
</script>

<style src="../assets/css/TerminalPane.css" scoped></style>
