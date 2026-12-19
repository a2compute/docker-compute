<!--
  Interactive desktop simulator for the A2Compute landing page.
  Features a live OS bar with Applications menu, clickable desktop icons,
  draggable/focusable Browser, Files, Terminal, and Quickstart windows,
  a bottom dock, and a floating "Human" cursor tag.
-->
<template>
  <div
    ref="stageRef"
    class="sim-frame"
    @mousemove="onMouseMove"
    @mouseenter="cursorVisible = true"
    @mouseleave="cursorVisible = false"
    @click="closeMenus"
  >
    <!-- Top OS Bar -->
    <div class="sim-topbar">
      <div class="sim-topbar-left">
        <button
          type="button"
          class="sim-apps-btn"
          :class="{ open: showAppsMenu }"
          @click.stop="showAppsMenu = !showAppsMenu"
        >
          <span class="sim-apps-dots" aria-hidden="true">
            <i /><i /><i /><i />
          </span>
          <span>Applications</span>
        </button>

        <div v-if="showAppsMenu" class="sim-apps-menu" @click.stop>
          <div class="sim-menu-label">Applications</div>
          <button type="button" class="sim-menu-item" @click="openWindow('browser')">
            <HugeiconsIcon :icon="Globe02Icon" :size="14" />
            <span>Browser</span>
          </button>
          <button type="button" class="sim-menu-item" @click="openWindow('files')">
            <HugeiconsIcon :icon="Folder01Icon" :size="14" />
            <span>Files</span>
          </button>
          <button type="button" class="sim-menu-item" @click="openWindow('terminal')">
            <HugeiconsIcon :icon="TerminalIcon" :size="14" />
            <span>Terminal</span>
          </button>
          <button type="button" class="sim-menu-item" @click="openWindow('quickstart')">
            <HugeiconsIcon :icon="File01Icon" :size="14" />
            <span>quickstart.md</span>
          </button>
          <div class="sim-menu-sep" />
          <button type="button" class="sim-menu-item" @click="setThemeMode('linux')">
            <HugeiconsIcon :icon="ComputerIcon" :size="14" />
            <span>Linux Desktop</span>
            <span v-if="osMode === 'linux'" class="sim-menu-check">●</span>
          </button>
          <button type="button" class="sim-menu-item" @click="setThemeMode('terminal')">
            <HugeiconsIcon :icon="CodeIcon" :size="14" />
            <span>Terminal-Only Box</span>
            <span v-if="osMode === 'terminal'" class="sim-menu-check">●</span>
          </button>
          <div class="sim-menu-sep" />
          <button type="button" class="sim-menu-item" @click="resetLayout">
            <HugeiconsIcon :icon="Refresh01Icon" :size="14" />
            <span>Reset Desktop</span>
          </button>
        </div>
      </div>

      <div class="sim-topbar-center">
        <span class="sim-os-pill">
          {{ osMode === "linux" ? "ubuntu-desktop-24.04" : "ubuntu-headless-cli" }}
        </span>
      </div>

      <div class="sim-topbar-right">
        <span class="sim-status-dot" title="Connected via noVNC" />
        <span class="sim-clock">{{ clockLabel }}</span>
      </div>
    </div>

    <!-- Desktop Canvas -->
    <div class="sim-canvas" :class="`mode-${osMode}`">
      <!-- Monochrome Desert-Dunes Wallpaper SVG -->
      <svg
        class="sim-wallpaper"
        viewBox="0 0 1200 660"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0a0a0c" />
            <stop offset="55%" stop-color="#17171b" />
            <stop offset="100%" stop-color="#222227" />
          </linearGradient>
          <linearGradient id="duneBack" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#2e2e34" />
            <stop offset="100%" stop-color="#111114" />
          </linearGradient>
          <linearGradient id="duneMid" x1="0" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stop-color="#3e3e46" />
            <stop offset="55%" stop-color="#1b1b20" />
            <stop offset="100%" stop-color="#0b0b0d" />
          </linearGradient>
          <linearGradient id="duneFront" x1="0.2" y1="0" x2="0.9" y2="1">
            <stop offset="0%" stop-color="#28282e" />
            <stop offset="60%" stop-color="#121215" />
            <stop offset="100%" stop-color="#08080a" />
          </linearGradient>
        </defs>
        <rect width="1200" height="660" fill="url(#skyGrad)" />
        <path
          d="M0 390 Q240 285 520 355 T1200 320 L1200 660 L0 660 Z"
          fill="url(#duneBack)"
          opacity="0.72"
        />
        <path
          d="M0 440 Q320 330 650 420 T1200 385 L1200 660 L0 660 Z"
          fill="url(#duneMid)"
        />
        <path
          d="M0 520 Q280 445 610 515 T1200 475 L1200 660 L0 660 Z"
          fill="url(#duneFront)"
        />
      </svg>

      <!-- Left Desktop Icons -->
      <div class="sim-icons-left">
        <button
          type="button"
          class="sim-desk-icon"
          :class="{ selected: selectedIcon === 'browser' }"
          @click.stop="selectOrOpen('browser')"
          @dblclick.stop="openWindow('browser')"
        >
          <span class="sim-icon-box">
            <HugeiconsIcon :icon="Globe02Icon" :size="22" />
          </span>
          <span class="sim-icon-label">Browser</span>
        </button>

        <button
          type="button"
          class="sim-desk-icon"
          :class="{ selected: selectedIcon === 'quickstart' }"
          @click.stop="selectOrOpen('quickstart')"
          @dblclick.stop="openWindow('quickstart')"
        >
          <span class="sim-icon-box">
            <HugeiconsIcon :icon="File01Icon" :size="22" />
          </span>
          <span class="sim-icon-label">quickstart.md</span>
        </button>

        <button
          type="button"
          class="sim-desk-icon"
          :class="{ selected: selectedIcon === 'files' }"
          @click.stop="selectOrOpen('files')"
          @dblclick.stop="openWindow('files')"
        >
          <span class="sim-icon-box">
            <HugeiconsIcon :icon="Folder01Icon" :size="22" />
          </span>
          <span class="sim-icon-label">Files</span>
        </button>

        <button
          type="button"
          class="sim-desk-icon"
          :class="{ selected: selectedIcon === 'terminal' }"
          @click.stop="selectOrOpen('terminal')"
          @dblclick.stop="openWindow('terminal')"
        >
          <span class="sim-icon-box">
            <HugeiconsIcon :icon="TerminalIcon" :size="22" />
          </span>
          <span class="sim-icon-label">Terminal</span>
        </button>
      </div>

      <!-- Right Desktop Mode Icons -->
      <div class="sim-icons-right">
        <button
          type="button"
          class="sim-desk-icon"
          :class="{ selected: osMode === 'linux' }"
          @click.stop="setThemeMode('linux')"
        >
          <span class="sim-icon-box">
            <HugeiconsIcon :icon="ComputerIcon" :size="22" />
          </span>
          <span class="sim-icon-label">Linux GUI</span>
        </button>

        <button
          type="button"
          class="sim-desk-icon"
          :class="{ selected: osMode === 'terminal' }"
          @click.stop="setThemeMode('terminal')"
        >
          <span class="sim-icon-box">
            <HugeiconsIcon :icon="CodeIcon" :size="22" />
          </span>
          <span class="sim-icon-label">Headless</span>
        </button>
      </div>

      <!-- Interactive Windows -->
      <div
        v-for="win in openWindows"
        :key="win.id"
        class="sim-win"
        :class="{ focused: activeWindowId === win.id }"
        :style="{
          left: win.x + 'px',
          top: win.y + 'px',
          width: win.w + 'px',
          height: win.h + 'px',
          zIndex: win.z,
        }"
        @mousedown="focusWindow(win.id)"
        @click.stop
      >
        <div class="sim-win-bar" @mousedown="startDrag($event, win)">
          <span class="sim-win-title">{{ win.title }}</span>
          <div class="sim-win-controls">
            <button
              type="button"
              class="sim-win-ctrl"
              @click.stop="minimizeWindow(win.id)"
              title="Minimize"
            >
              —
            </button>
            <button
              type="button"
              class="sim-win-ctrl close"
              @click.stop="closeWindow(win.id)"
              title="Close"
            >
              ×
            </button>
          </div>
        </div>

        <!-- Browser Window -->
        <div v-if="win.id === 'browser'" class="sim-win-body sim-browser">
          <div class="sim-browser-nav">
            <div class="sim-url-bar">
              <HugeiconsIcon :icon="Globe02Icon" :size="12" />
              <span>https://a2compute.dev/dashboard</span>
            </div>
          </div>
          <div class="sim-browser-stage">
            <img :src="a2Logo" alt="A2Compute" class="sim-browser-logo" />
            <h3>A2Compute</h3>
            <p>Instant Linux desktops &amp; terminals for your AI agents.</p>
            <button
              type="button"
              class="sim-browser-cta"
              @click="emit('launch')"
            >
              Start building
            </button>
          </div>
        </div>

        <!-- Files Window -->
        <div v-else-if="win.id === 'files'" class="sim-win-body sim-files">
          <div class="sim-files-sidebar">
            <button
              type="button"
              class="sim-file-nav"
              :class="{ active: filesTab === 'home' }"
              @click="filesTab = 'home'"
            >
              Home
            </button>
            <button
              type="button"
              class="sim-file-nav"
              :class="{ active: filesTab === 'projects' }"
              @click="filesTab = 'projects'"
            >
              Projects
            </button>
            <button
              type="button"
              class="sim-file-nav"
              :class="{ active: filesTab === 'guides' }"
              @click="filesTab = 'guides'"
            >
              Guides
            </button>
          </div>
          <div class="sim-files-main">
            <div class="sim-files-grid">
              <button
                v-for="item in currentFiles"
                :key="item.name"
                type="button"
                class="sim-file-tile"
                @click="onFileClick(item)"
              >
                <HugeiconsIcon
                  :icon="item.type === 'folder' ? Folder01Icon : File01Icon"
                  :size="24"
                />
                <span>{{ item.name }}</span>
              </button>
            </div>
            <div class="sim-files-status">{{ currentFiles.length }} items</div>
          </div>
        </div>

        <!-- Terminal Window -->
        <div
          v-else-if="win.id === 'terminal'"
          class="sim-win-body sim-terminal"
          @click="focusTerminalInput"
        >
          <div ref="termScrollRef" class="sim-term-output">
            <div
              v-for="(line, idx) in termLines"
              :key="idx"
              class="sim-term-line"
              :class="line.cls"
            >
              {{ line.text }}
            </div>
            <form class="sim-term-prompt-row" @submit.prevent="runTermCommand">
              <span class="sim-term-prompt">agent@a2compute:~$</span>
              <input
                ref="termInputRef"
                v-model="termInput"
                type="text"
                class="sim-term-input"
                spellcheck="false"
                autocomplete="off"
                placeholder="try: a2compute list"
              />
            </form>
          </div>
        </div>

        <!-- Quickstart Doc Window -->
        <div v-else-if="win.id === 'quickstart'" class="sim-win-body sim-doc">
          <pre class="sim-doc-pre"><code># A2Compute Quickstart

# 1. Authenticate with browser SSO
$ a2compute login --sso

# 2. Launch a cloud desktop for your agent
$ a2compute create --name agent-01 --type desktop

# 3. List all owned &amp; collab computers
$ a2compute list

# 4. Run a command or take over live in noVNC
$ a2compute exec agent-01 "uname -a"</code></pre>
        </div>
      </div>

      <!-- Floating Bottom Dock -->
      <div class="sim-dock" @click.stop>
        <button
          type="button"
          class="sim-dock-btn"
          :class="{ open: isWindowOpen('browser') }"
          @click="openWindow('browser')"
          title="Browser"
        >
          <HugeiconsIcon :icon="Globe02Icon" :size="18" />
        </button>
        <button
          type="button"
          class="sim-dock-btn"
          :class="{ open: isWindowOpen('files') }"
          @click="openWindow('files')"
          title="Files"
        >
          <HugeiconsIcon :icon="Folder01Icon" :size="18" />
        </button>
        <button
          type="button"
          class="sim-dock-btn"
          :class="{ open: isWindowOpen('terminal') }"
          @click="openWindow('terminal')"
          title="Terminal"
        >
          <HugeiconsIcon :icon="TerminalIcon" :size="18" />
        </button>
      </div>

      <!-- Subtle interactive hint -->
      <div v-if="openWindows.length === 0" class="sim-hint-pill">
        Click any icon or open the dock to try the live desktop
      </div>
    </div>

    <!-- Floating Yellow "Human" Cursor Pill -->
    <div
      v-if="cursorVisible"
      class="sim-cursor-tag"
      :style="{
        transform: `translate3d(${cursorX + 14}px, ${cursorY + 14}px, 0)`,
      }"
      aria-hidden="true"
    >
      Human
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  CodeIcon,
  ComputerIcon,
  File01Icon,
  Folder01Icon,
  Globe02Icon,
  Refresh01Icon,
  TerminalIcon,
} from "@hugeicons/core-free-icons";
import a2Logo from "../assets/images/logo.png";

const emit = defineEmits(["launch"]);

const stageRef = ref(null);
const termInputRef = ref(null);
const termScrollRef = ref(null);

const showAppsMenu = ref(false);
const selectedIcon = ref(null);
const osMode = ref("linux");
const filesTab = ref("home");

const cursorVisible = ref(false);
const cursorX = ref(0);
const cursorY = ref(0);

const clockLabel = ref("");
let clockTimer = null;

function updateClock() {
  clockLabel.value = new Date().toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

let zCounter = 10;
const activeWindowId = ref(null);

const windowCatalog = {
  browser: { id: "browser", title: "Browser", x: 170, y: 42, w: 500, h: 315 },
  files: { id: "files", title: "Files — Home", x: 205, y: 66, w: 510, h: 300 },
  terminal: { id: "terminal", title: "Terminal — bash", x: 155, y: 54, w: 520, h: 310 },
  quickstart: { id: "quickstart", title: "quickstart.md", x: 220, y: 58, w: 480, h: 290 },
};

const openWindows = reactive([]);

function isWindowOpen(id) {
  return openWindows.some((w) => w.id === id);
}

function focusWindow(id) {
  const win = openWindows.find((w) => w.id === id);
  if (!win) return;
  zCounter += 1;
  win.z = zCounter;
  activeWindowId.value = id;
}

function openWindow(id) {
  showAppsMenu.value = false;
  const existing = openWindows.find((w) => w.id === id);
  if (existing) {
    focusWindow(id);
    if (id === "terminal") nextTick(focusTerminalInput);
    return;
  }
  const tpl = windowCatalog[id];
  if (!tpl) return;
  const stageW = stageRef.value?.clientWidth || 920;
  const w = Math.min(tpl.w, Math.max(280, stageW - 44));
  const offset = (openWindows.length % 4) * 18;
  const x = Math.max(16, Math.min(tpl.x + offset, stageW - w - 16));
  zCounter += 1;
  openWindows.push({ ...tpl, w, x, y: tpl.y + offset, z: zCounter });
  activeWindowId.value = id;
  if (id === "terminal") nextTick(focusTerminalInput);
}

function selectOrOpen(id) {
  selectedIcon.value = id;
  openWindow(id);
}

function closeWindow(id) {
  const idx = openWindows.findIndex((w) => w.id === id);
  if (idx !== -1) openWindows.splice(idx, 1);
  if (activeWindowId.value === id) {
    const top = [...openWindows].sort((a, b) => b.z - a.z)[0];
    activeWindowId.value = top ? top.id : null;
  }
}

function minimizeWindow(id) {
  closeWindow(id);
}

function setThemeMode(mode) {
  osMode.value = mode;
  showAppsMenu.value = false;
  if (mode === "terminal") {
    openWindow("terminal");
  }
}

function resetLayout() {
  openWindows.splice(0, openWindows.length);
  selectedIcon.value = null;
  osMode.value = "linux";
  showAppsMenu.value = false;
}

function closeMenus() {
  showAppsMenu.value = false;
  selectedIcon.value = null;
}

// Dragging windows by title bar
let dragState = null;

function startDrag(e, win) {
  if (e.button !== 0) return;
  focusWindow(win.id);
  dragState = {
    win,
    startX: e.clientX,
    startY: e.clientY,
    origX: win.x,
    origY: win.y,
  };
  window.addEventListener("mousemove", onDragMove);
  window.addEventListener("mouseup", onDragEnd);
}

function onDragMove(e) {
  if (!dragState) return;
  const stage = stageRef.value;
  const maxW = stage ? stage.clientWidth - dragState.win.w - 8 : 600;
  const maxH = stage ? stage.clientHeight - dragState.win.h - 40 : 300;
  dragState.win.x = Math.max(8, Math.min(maxW, dragState.origX + (e.clientX - dragState.startX)));
  dragState.win.y = Math.max(8, Math.min(maxH, dragState.origY + (e.clientY - dragState.startY)));
}

function onDragEnd() {
  dragState = null;
  window.removeEventListener("mousemove", onDragMove);
  window.removeEventListener("mouseup", onDragEnd);
}

// Cursor tag tracking
function onMouseMove(e) {
  const rect = stageRef.value?.getBoundingClientRect();
  if (!rect) return;
  cursorX.value = e.clientX - rect.left;
  cursorY.value = e.clientY - rect.top;
}

// Interactive Files Explorer
const fileSystem = {
  home: [
    { name: "Desktop", type: "folder", targetTab: "projects" },
    { name: "Projects", type: "folder", targetTab: "projects" },
    { name: "Guides", type: "folder", targetTab: "guides" },
    { name: "quickstart.md", type: "file", openId: "quickstart" },
    { name: "welcome.txt", type: "file", openId: "quickstart" },
  ],
  projects: [
    { name: "browser-agent", type: "folder" },
    { name: "qa-runner", type: "folder" },
    { name: "agent.py", type: "file", openId: "terminal" },
  ],
  guides: [
    { name: "quickstart.md", type: "file", openId: "quickstart" },
    { name: "sso-setup.md", type: "file", openId: "quickstart" },
  ],
};

const currentFiles = computed(() => fileSystem[filesTab.value] || []);

function onFileClick(item) {
  if (item.targetTab) {
    filesTab.value = item.targetTab;
  } else if (item.openId) {
    openWindow(item.openId);
  }
}

// Interactive Mini-Terminal
const termInput = ref("");
const termLines = reactive([
  { text: "A2Compute Sandbox v2.4 (ubuntu-24.04) — type 'help' or 'a2compute list'", cls: "muted" },
  { text: "agent@a2compute:~$ a2compute whoami", cls: "cmd" },
  { text: "✓ Signed in via Browser SSO · workspace: default", cls: "accent" },
]);

function focusTerminalInput() {
  const el = Array.isArray(termInputRef.value) ? termInputRef.value[0] : termInputRef.value;
  el?.focus();
}

function runTermCommand() {
  const raw = termInput.value.trim();
  if (!raw) return;
  termLines.push({ text: `agent@a2compute:~$ ${raw}`, cls: "cmd" });
  termInput.value = "";

  const lower = raw.toLowerCase();
  if (lower === "clear") {
    termLines.splice(0, termLines.length);
  } else if (lower === "help") {
    termLines.push({ text: "Commands: a2compute list | a2compute create | whoami | ls | clear", cls: "muted" });
  } else if (lower === "whoami") {
    termLines.push({ text: "agent (role: owner · scopes: full)", cls: "accent" });
  } else if (lower === "ls") {
    termLines.push({ text: "Desktop   Projects   Guides   quickstart.md   welcome.txt", cls: "" });
  } else if (lower.startsWith("a2compute list")) {
    termLines.push({ text: "NAME           TYPE      STATUS    ISOWNER", cls: "muted" });
    termLines.push({ text: "agent-box-01   desktop   running   yes", cls: "accent" });
    termLines.push({ text: "build-runner   terminal  running   yes", cls: "accent" });
    termLines.push({ text: "team-qa-vm     desktop   running   collab", cls: "" });
  } else if (lower.startsWith("a2compute create")) {
    termLines.push({ text: "✓ Created sandbox 'agent-box-02' in 0.8s (VNC ready)", cls: "accent" });
  } else {
    termLines.push({ text: `bash: ${raw.split(" ")[0]}: try 'help' or 'a2compute list'`, cls: "muted" });
  }

  nextTick(() => {
    const scroller = Array.isArray(termScrollRef.value)
      ? termScrollRef.value[0]
      : termScrollRef.value;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  });
}

onMounted(() => {
  updateClock();
  clockTimer = setInterval(updateClock, 30000);
});

onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer);
  window.removeEventListener("mousemove", onDragMove);
  window.removeEventListener("mouseup", onDragEnd);
});
</script>

<style scoped>
.sim-frame {
  position: relative;
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--bg-chrome);
  overflow: hidden;
  box-shadow: 0 28px 90px rgba(0, 0, 0, 0.72);
  user-select: none;
  font-family: var(--font-sans);
}

/* --- Top OS Bar --- */
.sim-topbar {
  height: 32px;
  background: #080809;
  border-bottom: 1px solid var(--border-subtle);
  padding: 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--text);
  position: relative;
  z-index: 40;
}

.sim-topbar-left {
  position: relative;
  display: flex;
  align-items: center;
}

.sim-apps-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: transparent;
  border: none;
  color: var(--text);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  padding: 4px 8px;
  border-radius: 5px;
  cursor: pointer;
}

.sim-apps-btn:hover,
.sim-apps-btn.open {
  background: var(--surface2);
}

.sim-apps-dots {
  display: grid;
  grid-template-columns: repeat(2, 4px);
  gap: 2px;
}

.sim-apps-dots i {
  display: block;
  width: 4px;
  height: 4px;
  border-radius: 1px;
  background: var(--text-secondary);
}

.sim-apps-menu {
  position: absolute;
  top: 30px;
  left: 0;
  width: 205px;
  background: var(--popover-bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 6px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.75);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 60;
}

.sim-menu-label {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
  padding: 4px 8px;
}

.sim-menu-item {
  display: flex;
  align-items: center;
  gap: 9px;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 12px;
  padding: 7px 8px;
  border-radius: 5px;
  cursor: pointer;
  text-align: left;
}

.sim-menu-item:hover {
  background: var(--surface2);
  color: var(--text);
}

.sim-menu-check {
  margin-left: auto;
  color: var(--accent);
  font-size: 9px;
}

.sim-menu-sep {
  height: 1px;
  background: var(--border-subtle);
  margin: 4px 0;
}

.sim-topbar-center {
  display: flex;
  align-items: center;
}

.sim-os-pill {
  font-family: var(--font-ui);
  font-size: 10.5px;
  color: var(--muted);
}

.sim-topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sim-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 6px rgba(0, 229, 160, 0.5);
}

.sim-clock {
  font-family: var(--font-ui);
  font-size: 11px;
  color: var(--text-secondary);
}

/* --- Desktop Canvas --- */
.sim-canvas {
  position: relative;
  height: 490px;
  overflow: hidden;
  background: #0d0d10;
}

.sim-wallpaper {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.sim-canvas.mode-terminal .sim-wallpaper {
  opacity: 0.28;
}

.sim-icons-left {
  position: absolute;
  top: 22px;
  left: 20px;
  display: grid;
  grid-template-columns: repeat(2, 74px);
  gap: 16px 10px;
  z-index: 5;
}

.sim-icons-right {
  position: absolute;
  top: 22px;
  right: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  z-index: 5;
}

.sim-desk-icon {
  width: 74px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 6px 4px;
  color: var(--text);
  font-family: inherit;
  cursor: pointer;
  transition: background 0.14s, border-color 0.14s;
}

.sim-desk-icon:hover {
  background: rgba(255, 255, 255, 0.06);
}

.sim-desk-icon.selected {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.18);
}

.sim-icon-box {
  width: 42px;
  height: 42px;
  border-radius: 10px;
  background: rgba(17, 17, 19, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.14);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #f4f4f5;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.4);
}

.sim-icon-label {
  font-size: 11px;
  font-weight: 500;
  color: #f4f4f5;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
  white-space: nowrap;
}

/* --- Windows --- */
.sim-win {
  position: absolute;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.72);
}

.sim-win.focused {
  border-color: var(--border2);
}

.sim-win-bar {
  height: 32px;
  background: var(--bg-chrome);
  border-bottom: 1px solid var(--border-subtle);
  padding: 0 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: grab;
  flex-shrink: 0;
}

.sim-win-bar:active {
  cursor: grabbing;
}

.sim-win-title {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--text-secondary);
}

.sim-win-controls {
  display: flex;
  align-items: center;
  gap: 4px;
}

.sim-win-ctrl {
  width: 22px;
  height: 22px;
  border: none;
  background: transparent;
  color: var(--muted);
  border-radius: 4px;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.sim-win-ctrl:hover {
  background: var(--surface2);
  color: var(--text);
}

.sim-win-ctrl.close:hover {
  background: rgba(239, 68, 68, 0.2);
  color: #fca5a5;
}

.sim-win-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

/* Browser */
.sim-browser {
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.sim-browser-nav {
  padding: 7px 10px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-chrome);
}

.sim-url-bar {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 4px 10px;
  font-family: var(--font-ui);
  font-size: 11px;
  color: var(--text-secondary);
}

.sim-browser-stage {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 20px;
  gap: 8px;
}

.sim-browser-logo {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  object-fit: cover;
  border: 1px solid var(--border);
}

.sim-browser-stage h3 {
  margin: 4px 0 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--text);
}

.sim-browser-stage p {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
  max-width: 280px;
}

.sim-browser-cta {
  margin-top: 8px;
  background: #ffffff;
  color: #0b0b0c;
  border: none;
  border-radius: 6px;
  padding: 7px 14px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.sim-browser-cta:hover {
  background: #e4e4e7;
}

/* Files */
.sim-files {
  display: grid;
  grid-template-columns: 120px 1fr;
  background: var(--bg);
}

.sim-files-sidebar {
  border-right: 1px solid var(--border-subtle);
  background: var(--bg-chrome);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.sim-file-nav {
  background: transparent;
  border: none;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 11.5px;
  padding: 6px 8px;
  border-radius: 5px;
  text-align: left;
  cursor: pointer;
}

.sim-file-nav:hover,
.sim-file-nav.active {
  background: var(--surface2);
  color: var(--text);
}

.sim-files-main {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 12px;
}

.sim-files-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  gap: 10px;
}

.sim-file-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 6px;
  border-radius: 7px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 11px;
  cursor: pointer;
}

.sim-file-tile:hover {
  background: var(--surface2);
  border-color: var(--border);
  color: var(--text);
}

.sim-files-status {
  font-size: 10.5px;
  color: var(--muted);
  border-top: 1px solid var(--border-subtle);
  padding-top: 6px;
}

/* Terminal */
.sim-terminal {
  background: var(--bg-inset);
  padding: 12px;
  display: flex;
  flex-direction: column;
  cursor: text;
}

.sim-term-output {
  flex: 1;
  overflow-y: auto;
  font-family: var(--font-ui);
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text);
}

.sim-term-line {
  white-space: pre-wrap;
  word-break: break-word;
}

.sim-term-line.muted {
  color: var(--muted);
}

.sim-term-line.accent {
  color: var(--accent);
}

.sim-term-line.cmd {
  color: #ffffff;
}

.sim-term-prompt-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}

.sim-term-prompt {
  color: var(--accent);
  white-space: nowrap;
}

.sim-term-input {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  color: var(--text);
  font-family: var(--font-ui);
  font-size: 11.5px;
}

.sim-term-input::placeholder {
  color: var(--text-faint);
}

/* Quickstart Doc */
.sim-doc {
  background: var(--bg-inset);
  padding: 14px 16px;
  overflow: auto;
}

.sim-doc-pre {
  margin: 0;
  font-family: var(--font-ui);
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--text-secondary);
  white-space: pre-wrap;
}

/* --- Bottom Dock --- */
.sim-dock {
  position: absolute;
  bottom: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 12px;
  background: rgba(14, 14, 16, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(12px);
  z-index: 30;
}

.sim-dock-btn {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: rgba(255, 255, 255, 0.04);
  color: var(--text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 0.14s, background 0.14s, border-color 0.14s;
}

.sim-dock-btn:hover {
  transform: translateY(-3px);
  background: var(--surface2);
  border-color: var(--border2);
}

.sim-dock-btn.open::after {
  content: "";
  position: absolute;
  bottom: -4px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #ffffff;
}

.sim-hint-pill {
  position: absolute;
  bottom: 68px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 11px;
  color: var(--text-secondary);
  background: rgba(11, 11, 12, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.08);
  padding: 4px 12px;
  border-radius: 999px;
  backdrop-filter: blur(8px);
  pointer-events: none;
  white-space: nowrap;
}

/* --- Floating Yellow Human Cursor Pill --- */
.sim-cursor-tag {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 80;
  pointer-events: none;
  background: #d4e157;
  color: #111113;
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
  will-change: transform;
}

@media (max-width: 720px) {
  .sim-canvas {
    height: 390px;
  }
  .sim-icons-left {
    grid-template-columns: 70px;
  }
  .sim-cursor-tag {
    display: none;
  }
}
</style>
