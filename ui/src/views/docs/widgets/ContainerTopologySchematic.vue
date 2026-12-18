<!--
  Friendly, low-noise cutaway of what runs inside one Virtual PC for
  `/docs/design/container-internals`.
-->
<template>
  <div class="dw-card dw-simple">
    <div class="dw-head">
      <div>
        <div class="dw-kicker">Inside One Virtual PC</div>
        <div class="dw-title">What Runs Inside the Box</div>
      </div>

      <div class="dw-controls-row">
        <div class="dw-seg" role="tablist" aria-label="Choose virtual PC type">
          <button
            type="button"
            class="dw-seg-btn"
            :class="{ active: mode === 'desktop' }"
            @click="mode = 'desktop'"
          >
            Full Desktop
          </button>
          <button
            type="button"
            class="dw-seg-btn"
            :class="{ active: mode === 'terminal' }"
            @click="mode = 'terminal'"
          >
            Terminal Only
          </button>
        </div>
      </div>
    </div>

    <!-- Simple PC Number Picker to Show Automatic Port Numbering -->
    <div class="dw-pc-picker-bar">
      <span class="dw-kv-label">Preview automatic doors for:</span>
      <div class="dw-pills">
        <button
          v-for="n in [1, 2, 3, 4, 5]"
          :key="n"
          type="button"
          class="dw-pill"
          :class="{ active: pcNumber === n }"
          @click="pcNumber = n"
        >
          PC #{{ n }}
        </button>
      </div>
    </div>

    <!-- Clean 4-Room Grid (No Spaghetti Lines) -->
    <div class="dw-rooms-grid">
      <button
        v-for="room in rooms"
        :key="room.id"
        type="button"
        class="dw-room-card"
        :class="{
          active: selectedRoom === room.id,
          off: mode === 'terminal' && room.desktopOnly,
        }"
        @click="selectedRoom = room.id"
      >
        <div class="dw-room-top">
          <span class="dw-dot-lg" :style="{ background: room.color }" />
          <strong class="dw-room-name">{{ room.name }}</strong>
          <span class="dw-room-port">
            {{
              mode === "terminal" && room.desktopOnly
                ? "Off"
                : room.port(pcNumber - 1)
            }}
          </span>
        </div>
        <p class="dw-room-summary">{{ room.short }}</p>
      </button>
    </div>

    <!-- Friendly Inspector -->
    <div v-if="activeRoom" class="dw-inspector dw-inspector-calm">
      <div class="dw-inspector-top">
        <div class="dw-inspector-title-row">
          <span class="dw-dot-lg" :style="{ background: activeRoom.color }" />
          <strong class="dw-inspector-title">{{ activeRoom.name }}</strong>
          <span class="dw-tag">{{ activeRoom.tech }}</span>
          <span
            v-if="mode === 'terminal' && activeRoom.desktopOnly"
            class="dw-tag warn"
          >
            Not needed in Terminal Only mode
          </span>
        </div>
      </div>

      <p class="dw-inspector-desc">{{ activeRoom.plain }}</p>
      <div class="dw-rationale">
        <span class="dw-rationale-label">Why it helps:</span>
        <span>{{ activeRoom.why }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";

const mode = ref("desktop");
const pcNumber = ref(1);
const selectedRoom = ref("screen");

const rooms = [
  {
    id: "screen",
    name: "Live Screen",
    short: "Desktop window you see and click in your browser.",
    color: "#34d399",
    desktopOnly: true,
    tech: "TigerVNC + noVNC",
    port: (slot) => `Port ${6080 + slot}`,
    plain:
      "Runs a real Linux desktop with Chrome, a file manager, and an editor, then streams the picture straight to your browser.",
    why: "If you accidentally log out of the desktop, it automatically restarts itself in 2 seconds without losing your container.",
  },
  {
    id: "terminal",
    name: "Command Line",
    short: "Interactive shell for typing commands and running code.",
    color: "#818cf8",
    desktopOnly: false,
    tech: "ttyd",
    port: (slot) => `Port ${7080 + slot}`,
    plain:
      "Gives both humans (in the browser terminal) and AI agents a fast Linux shell. Access always passes through The Manager first so permissions are checked.",
    why: "Automatically resizes to match your browser window and supports full color output.",
  },
  {
    id: "sound",
    name: "Virtual Speaker",
    short: "Streams audio from apps inside the PC to your browser.",
    color: "#38bdf8",
    desktopOnly: true,
    tech: "PulseAudio VirtualSink",
    port: (slot) => `Port ${5050 + slot}`,
    plain:
      "Virtual PCs have no physical sound card, so A2Compute creates a virtual speaker inside Linux and sends the audio straight to your browser.",
    why: "Lets you hear videos or alerts playing inside a remote sandbox with zero extra setup.",
  },
  {
    id: "storage",
    name: "Backup Safe & Shared Folder",
    short: "Private encrypted snapshots plus optional shared files.",
    color: "#fbbf24",
    desktopOnly: false,
    tech: "Restic + Docker Volumes",
    port: () => "Private Disk",
    plain:
      "Every PC has its own locked backup drawer so you can undo mistakes, plus a separate shared folder (`/mnt/shared`) when multiple PCs need to exchange files.",
    why: "Shared folders stay outside backups so restoring one PC never accidentally overwrites files shared with teammates.",
  },
];

const activeRoom = computed(
  () => rooms.find((r) => r.id === selectedRoom.value) || rooms[0],
);
</script>
