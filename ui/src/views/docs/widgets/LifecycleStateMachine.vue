<!--
  Simple, friendly Virtual PC Remote Control for `/docs/design/data-and-lifecycle`.
  Shows what happens to open apps, saved files, and host memory in each state.
-->
<template>
  <div class="dw-card dw-simple">
    <div class="dw-head">
      <div>
        <div class="dw-kicker">Interactive PC Controls</div>
        <div class="dw-title">What Each PC State Means</div>
      </div>
      <span class="dw-hint">Click any state to compare</span>
    </div>

    <!-- Clean 5-State Row -->
    <div class="dw-state-row" role="tablist" aria-label="Virtual PC states">
      <button
        v-for="st in states"
        :key="st.id"
        type="button"
        class="dw-state-pill"
        :class="{ active: currentState === st.id }"
        @click="currentState = st.id"
      >
        <span class="dw-dot-lg" :style="{ background: st.color }" />
        <div class="dw-state-copy">
          <strong>{{ st.label }}</strong>
          <span>{{ st.short }}</span>
        </div>
      </button>
    </div>

    <!-- Crystal-Clear 3-Column Comparison -->
    <div v-if="activeState" class="dw-inspector dw-inspector-calm">
      <p class="dw-inspector-desc">{{ activeState.plain }}</p>

      <div class="dw-facts-grid">
        <div class="dw-fact-box">
          <span class="dw-kv-label">Open Apps</span>
          <strong>{{ activeState.apps }}</strong>
        </div>
        <div class="dw-fact-box">
          <span class="dw-kv-label">Your Files &amp; Backups</span>
          <strong>{{ activeState.files }}</strong>
        </div>
        <div class="dw-fact-box">
          <span class="dw-kv-label">Host CPU &amp; RAM</span>
          <strong>{{ activeState.resources }}</strong>
        </div>
      </div>

      <div class="dw-rationale">
        <span class="dw-rationale-label">Best used when:</span>
        <span>{{ activeState.when }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";

const currentState = ref("running");

const states = [
  {
    id: "starting",
    label: "Starting",
    short: "Waking up",
    color: "#38bdf8",
    plain:
      "A2Compute creates or wakes the container, waits until the screen and terminal are actually ready to answer, and then opens your view.",
    apps: "Launching desktop",
    files: "Safe on disk",
    resources: "Warming up",
    when: "Takes just a few seconds — you see a loading spinner until the desktop is ready to click.",
  },
  {
    id: "running",
    label: "Running",
    short: "Live & active",
    color: "#34d399",
    plain:
      "The virtual PC is fully awake. You can watch the desktop, type in the terminal, and let AI agents run tasks.",
    apps: "Running live",
    files: "Saved + daily backup",
    resources: "Using CPU & RAM",
    when: "You or an AI agent are actively working inside the computer.",
  },
  {
    id: "paused",
    label: "Paused",
    short: "Frozen in place",
    color: "#fbbf24",
    plain:
      "Freezes every program right where it is — like hitting pause on a movie. Unpausing resumes instantly without reopening any windows.",
    apps: "Frozen exactly as left",
    files: "Safe on disk",
    resources: "Zero CPU, keeps RAM",
    when: "You want to step away briefly and pick up at the exact same second later.",
  },
  {
    id: "stopped",
    label: "Stopped",
    short: "Powered off",
    color: "#a1a1aa",
    plain:
      "Shuts the virtual computer down cleanly. All your files, installed software, and saved backups stay on disk until you turn it back on.",
    apps: "Closed cleanly",
    files: "100% preserved",
    resources: "Zero CPU & zero RAM",
    when: "You are done for the day or want scheduled jobs to wake the PC only when needed.",
  },
  {
    id: "deleted",
    label: "Deleted",
    short: "Removed cleanly",
    color: "#ef4444",
    plain:
      "Removes the virtual PC container and its activity history while retaining its private snapshot backup volume by default (pass --all or ?all=true to also delete the backup volume). Shared folders always remain untouched for your other PCs.",
    apps: "Removed",
    files: "Snapshot volume retained (unless --all)",
    resources: "Container freed (backup kept by default)",
    when: "A temporary sandbox or test environment is no longer needed.",
  },
];

const activeState = computed(
  () => states.find((s) => s.id === currentState.value) || states[1],
);
</script>
