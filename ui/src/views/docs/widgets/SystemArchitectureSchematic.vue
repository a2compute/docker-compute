<!--
  Simple, calm 4-block interactive overview blueprint for `/docs/design/overview`.
  Designed so anyone can understand how A2Compute fits together in 5 seconds.
-->
<template>
  <div class="dw-card dw-simple">
    <div class="dw-head">
      <div>
        <div class="dw-kicker">Interactive Map</div>
        <div class="dw-title">How the 4 Parts Work Together</div>
      </div>
      <span class="dw-hint">Click any box to see what it does</span>
    </div>

    <!-- Clean 4-Step Horizontal Blueprint -->
    <div class="dw-canvas-wrap">
      <svg
        class="dw-svg dw-svg-calm"
        viewBox="0 0 760 154"
        role="img"
        aria-label="Four-part overview of A2Compute: You or AI, The Manager, Memory and Keys, and Virtual PCs"
      >
        <defs>
          <marker
            id="dw-simple-arr"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#71717a" />
          </marker>
          <marker
            id="dw-simple-arr-hi"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#818cf8" />
          </marker>
        </defs>

        <rect width="760" height="154" rx="10" fill="#09090b" />

        <!-- Simple Straight Arrows Between Blocks -->
        <line
          x1="178"
          y1="77"
          x2="210"
          y2="77"
          :stroke="selectedId === 'you' || selectedId === 'manager' ? '#818cf8' : '#3f3f46'"
          stroke-width="2"
          :marker-end="
            selectedId === 'you' || selectedId === 'manager'
              ? 'url(#dw-simple-arr-hi)'
              : 'url(#dw-simple-arr)'
          "
        />
        <line
          x1="366"
          y1="77"
          x2="398"
          y2="77"
          :stroke="selectedId === 'manager' || selectedId === 'memory' ? '#818cf8' : '#3f3f46'"
          stroke-width="2"
          :marker-end="
            selectedId === 'manager' || selectedId === 'memory'
              ? 'url(#dw-simple-arr-hi)'
              : 'url(#dw-simple-arr)'
          "
        />
        <line
          x1="554"
          y1="77"
          x2="586"
          y2="77"
          :stroke="selectedId === 'memory' || selectedId === 'pcs' ? '#818cf8' : '#3f3f46'"
          stroke-width="2"
          :marker-end="
            selectedId === 'memory' || selectedId === 'pcs'
              ? 'url(#dw-simple-arr-hi)'
              : 'url(#dw-simple-arr)'
          "
        />

        <!-- Direct Fast-Lane Video Line (You -> Virtual PCs) -->
        <path
          d="M 98 118 C 98 144, 662 144, 662 118"
          fill="none"
          :stroke="selectedId === 'you' || selectedId === 'pcs' ? '#34d399' : '#27272a'"
          stroke-width="1.6"
          stroke-dasharray="5 5"
        />
        <text
          x="380"
          y="141"
          text-anchor="middle"
          class="dw-edge-label"
          :fill="selectedId === 'you' || selectedId === 'pcs' ? '#34d399' : '#71717a'"
        >
          Live screen video &amp; sound go directly for speed
        </text>

        <!-- 4 Clean Blocks -->
        <g
          v-for="(node, idx) in nodes"
          :key="node.id"
          class="dw-node"
          :class="{ selected: selectedId === node.id }"
          role="button"
          tabindex="0"
          @click="selectedId = node.id"
          @keydown.enter.prevent="selectedId = node.id"
          @keydown.space.prevent="selectedId = node.id"
        >
          <rect
            :x="node.x"
            y="26"
            width="156"
            height="90"
            rx="10"
            :fill="selectedId === node.id ? '#171722' : '#111113'"
            :stroke="selectedId === node.id ? node.color : '#27272a'"
            :stroke-width="selectedId === node.id ? 2 : 1.2"
          />
          <circle :cx="node.x + 18" cy="46" r="5" :fill="node.color" />
          <text :x="node.x + 30" y="50" class="dw-simple-step">
            STEP {{ idx + 1 }}
          </text>
          <text :x="node.x + 16" y="75" class="dw-simple-title">
            {{ node.title }}
          </text>
          <text :x="node.x + 16" y="96" class="dw-simple-sub">
            {{ node.short }}
          </text>
        </g>
      </svg>
    </div>

    <!-- Calm Plain-English Explanation -->
    <div v-if="activeNode" class="dw-inspector dw-inspector-calm">
      <div class="dw-inspector-top">
        <div class="dw-inspector-title-row">
          <span class="dw-dot-lg" :style="{ background: activeNode.color }" />
          <strong class="dw-inspector-title">{{ activeNode.title }}</strong>
          <span class="dw-tag">{{ activeNode.tech }}</span>
        </div>
      </div>

      <p class="dw-inspector-desc">{{ activeNode.plain }}</p>

      <ul class="dw-plain-list">
        <li v-for="point in activeNode.points" :key="point">{{ point }}</li>
      </ul>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";

const selectedId = ref("you");

const nodes = [
  {
    id: "you",
    x: 20,
    title: "You or Your AI",
    short: "Browser or command line",
    color: "#34d399",
    tech: "Web Dashboard & CLI",
    plain:
      "You watch and click inside your web browser, while an AI agent sends clicks, typing, or code through the exact same system.",
    points: [
      "Watch your AI work live on screen, just like screen-sharing.",
      "Take over the mouse or keyboard anytime without stopping the agent.",
      "Works from the web dashboard or a simple terminal command.",
    ],
  },
  {
    id: "manager",
    x: 208,
    title: "The Manager",
    short: "Checks rules & routes tasks",
    color: "#818cf8",
    tech: "API Server (:3813)",
    plain:
      "Acts like the front desk of a building. Every request stops here first to verify who is asking and whether they are allowed.",
    points: [
      "Starts, pauses, stops, and backs up virtual computers on demand.",
      "Blocks unauthorized people or agents before they can touch a PC.",
      "Sends live status updates to your screen when something changes.",
    ],
  },
  {
    id: "memory",
    x: 396,
    title: "Memory & Keys",
    short: "Saved state & history",
    color: "#fbbf24",
    tech: "Local SQLite Files",
    plain:
      "Keeps a tidy notebook on your host machine so nothing is forgotten when you close your browser or restart the app.",
    points: [
      "Remembers your workspaces, schedules, and who has access to each PC.",
      "Saves a separate activity log for each computer so deleting a PC cleans up cleanly.",
      "Holds backup encryption keys safely outside the virtual PCs.",
    ],
  },
  {
    id: "pcs",
    x: 584,
    title: "Virtual PCs",
    short: "Private Linux rooms",
    color: "#38bdf8",
    tech: "Docker Containers",
    plain:
      "Each virtual computer runs in its own sealed Linux box. If an AI breaks something inside one PC, your real computer stays untouched.",
    points: [
      "Choose a full desktop with a browser, or a lightweight terminal-only box.",
      "Boots in seconds instead of waiting minutes like a traditional VM.",
      "Can be rolled back to an earlier backup with one click.",
    ],
  },
];

const activeNode = computed(
  () => nodes.find((n) => n.id === selectedId.value) || nodes[0],
);
</script>
