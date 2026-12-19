<template>
  <div
    class="computer-card"
    @click="$emit('open', agent)"
    @mouseenter="$emit('hover', agent.id)"
    @mouseleave="$emit('hover', null)"
  >
    <div class="card-screen">
      <template v-if="agent.type !== 'terminal'">
        <template v-if="agent.port && !agent.pending && !isStopped && !gaveUp">
          <MiniVnc
            :hostname="agent.hostname"
            :port="agent.port"
            :password="agent.password"
            :container-name="agent.containerId || agent.name"
            @give-up="gaveUp = true"
          />
          <div class="card-overlay" :class="{ visible: isHovering }">
            <button class="overlay-open">Open</button>
          </div>
        </template>
        <div v-else-if="gaveUp" class="booting-screen stopped-screen">
          <span class="booting-text unreachable-text">Deleted / Stopped</span>
        </div>
        <div v-else-if="isStopped" class="booting-screen stopped-screen">
          <span class="booting-text">Stopped</span>
        </div>
        <div v-else class="booting-screen">
          <BootingSpinner />
          <span class="booting-text">{{
            agent.pending ? "Booting..." : "Starting..."
          }}</span>
        </div>
      </template>
      <template v-else>
        <div v-if="agent.pending" class="booting-screen">
          <BootingSpinner />
          <span class="booting-text">Booting...</span>
        </div>
        <div v-else-if="isStopped" class="booting-screen stopped-screen">
          <span class="booting-text">Stopped</span>
        </div>
        <div v-else class="terminal-card-screen">
          <div class="terminal-screen-header">
            <div class="window-dots">
              <span class="dot red" />
              <span class="dot yellow" />
              <span class="dot green" />
            </div>
            <span class="window-title">bash - alpine</span>
          </div>
          <div class="terminal-screen-body">
            <div class="terminal-badge">
              <HugeiconsIcon
                :icon="TerminalIcon"
                :size="20"
                class="term-code-icon"
              />
              <span class="term-text">Terminal</span>
            </div>
          </div>
        </div>
        <div class="card-overlay" :class="{ visible: isHovering }">
          <button class="overlay-open">Open</button>
        </div>
      </template>
    </div>

    <div class="card-footer">
      <span class="card-name">{{ agent.name }}</span>
      <!-- <span class="card-os">{{ agent.os }}</span> -->
      <span v-if="agent.pending" class="badge-pending">Pending</span>
      <button
        class="card-menu"
        @click.stop="$emit('contextmenu', agent, $event)"
        title="Options"
      >
        <HugeiconsIcon :icon="MoreHorizontalIcon" :size="20" />
      </button>
    </div>
  </div>
</template>

<script setup>
// Renders one computer card in the fleet grid.
// Props: agent (Object), isHovering (Boolean)
// Emits: open(agent), hover(agentId|null), contextmenu(agent, event)

import { computed, ref } from "vue";
import MiniVnc from "./MiniVnc.vue";
import BootingSpinner from "./BootingSpinner.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import { TerminalIcon } from "@hugeicons/core-free-icons";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";

const props = defineProps({
  agent: { type: Object, required: true },
  isHovering: { type: Boolean, default: false },
});
defineEmits(["open", "hover", "contextmenu"]);

const isStopped = computed(
  () => props.agent.status === "stopped" || props.agent.status === "exited",
);

// Set to true when MiniVnc gives up retrying after MAX_RETRIES failed attempts
const gaveUp = ref(false);
</script>
