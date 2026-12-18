<!--
  Calm, easy-to-follow 3-story interactive workflow player for `/docs/design/workflows`.
  Uses plain English and clean visual arrows so anyone can trace how A2Compute works.
-->
<template>
  <div class="dw-card dw-simple">
    <div class="dw-head">
      <div>
        <div class="dw-kicker">Interactive Walkthrough</div>
        <div class="dw-title">{{ activeStory.title }}</div>
      </div>

      <div class="dw-wf-controls">
        <button
          type="button"
          class="dw-btn"
          :disabled="stepIdx === 0"
          @click="prevStep"
        >
          ← Back
        </button>
        <button type="button" class="dw-btn primary" @click="toggleAutoplay">
          {{ playing ? "Pause" : "Play" }}
        </button>
        <button
          type="button"
          class="dw-btn"
          :disabled="stepIdx === activeStory.steps.length - 1"
          @click="nextStep"
        >
          Next →
        </button>
      </div>
    </div>

    <!-- 3 Plain-English Story Tabs -->
    <div class="dw-wf-tabs" role="tablist" aria-label="Choose a workflow story">
      <button
        v-for="story in stories"
        :key="story.id"
        type="button"
        class="dw-wf-tab"
        :class="{ active: story.id === activeStoryId }"
        @click="selectStory(story.id)"
      >
        <span>{{ story.tabLabel }}</span>
      </button>
    </div>

    <!-- Clean 4-Actor Diagram -->
    <div class="dw-canvas-wrap">
      <svg
        class="dw-svg dw-svg-calm"
        viewBox="0 0 740 156"
        role="img"
        :aria-label="`Step-by-step diagram for ${activeStory.title}`"
      >
        <defs>
          <marker
            id="dw-story-arrow"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" :fill="currentStep.color" />
          </marker>
        </defs>

        <rect width="740" height="156" rx="10" fill="#09090b" />

        <!-- Subtle guide line -->
        <line
          x1="95"
          y1="82"
          x2="645"
          y2="82"
          stroke="#27272a"
          stroke-width="2"
          stroke-dasharray="4 5"
        />

        <!-- Single clean glowing arc for current step -->
        <path
          :key="`${activeStoryId}-${stepIdx}`"
          :d="activeArcPath"
          fill="none"
          :stroke="currentStep.color"
          stroke-width="2.6"
          marker-end="url(#dw-story-arrow)"
          class="dw-wf-arc"
        />

        <!-- Action label on the arc -->
        <g :transform="`translate(${arcMidX}, ${arcLabelY})`">
          <rect
            x="-76"
            y="-12"
            width="152"
            height="24"
            rx="12"
            fill="#141419"
            :stroke="currentStep.color"
            stroke-width="1.2"
          />
          <text
            x="0"
            y="4"
            text-anchor="middle"
            class="dw-wf-pill-txt"
            :fill="currentStep.color"
          >
            {{ currentStep.actionLabel }}
          </text>
        </g>

        <!-- Actors -->
        <g
          v-for="(actor, idx) in activeStory.actors"
          :key="actor.id"
          :transform="`translate(${actorX(idx)}, 82)`"
        >
          <rect
            x="-70"
            y="-26"
            width="140"
            height="52"
            rx="9"
            :fill="isActorActive(actor.id) ? '#181822' : '#111113'"
            :stroke="isActorActive(actor.id) ? currentStep.color : '#27272a'"
            :stroke-width="isActorActive(actor.id) ? 2 : 1.2"
          />
          <text x="0" y="-3" text-anchor="middle" class="dw-actor-name">
            {{ actor.label }}
          </text>
          <text x="0" y="14" text-anchor="middle" class="dw-actor-sub">
            {{ actor.sub }}
          </text>
        </g>
      </svg>
    </div>

    <!-- Simple Numbered Step Pills -->
    <div class="dw-timeline">
      <button
        v-for="(st, idx) in activeStory.steps"
        :key="idx"
        type="button"
        class="dw-step-chip"
        :class="{ active: idx === stepIdx, done: idx < stepIdx }"
        @click="jumpToStep(idx)"
      >
        <span class="dw-step-idx">{{ idx + 1 }}</span>
        <span>{{ st.short }}</span>
      </button>
    </div>

    <!-- Plain-English Step Explanation -->
    <div class="dw-inspector dw-inspector-calm">
      <div class="dw-inspector-top">
        <div class="dw-inspector-title-row">
          <span class="dw-dot-lg" :style="{ background: currentStep.color }" />
          <strong class="dw-inspector-title">
            Step {{ stepIdx + 1 }} of {{ activeStory.steps.length }}:
            {{ currentStep.title }}
          </strong>
        </div>
      </div>

      <p class="dw-inspector-desc">{{ currentStep.plain }}</p>

      <div class="dw-rationale">
        <span class="dw-rationale-label">Under the hood:</span>
        <code>{{ currentStep.underHood }}</code>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from "vue";

const stories = [
  {
    id: "ai-click",
    tabLabel: "1. AI Clicks a Button",
    title: "How an AI Looks at the Screen and Clicks",
    actors: [
      { id: "ai", label: "AI Agent", sub: "Decides next move" },
      { id: "mgr", label: "The Manager", sub: "Checks permission" },
      { id: "pc", label: "Virtual PC", sub: "Linux desktop" },
      { id: "log", label: "History Log", sub: "Records action" },
    ],
    steps: [
      {
        short: "Take picture",
        title: "AI asks for a screenshot",
        from: "ai",
        to: "pc",
        actionLabel: "Take a picture",
        color: "#818cf8",
        plain:
          "First, the AI needs to see what is on the screen. It asks The Manager for a fresh screenshot of the virtual desktop.",
        underHood: "GET /api/v1/computers/:id/screenshot → scrot PNG",
      },
      {
        short: "Check access",
        title: "The Manager verifies permission and cursor lock",
        from: "ai",
        to: "mgr",
        actionLabel: "Can this AI click?",
        color: "#f472b6",
        plain:
          "The AI picks where to click and sends the coordinates. The Manager confirms the AI has permission and no other agent is currently holding the mouse.",
        underHood: "Checks pc:gui role + ResourceLease lock",
      },
      {
        short: "Click screen",
        title: "Virtual PC moves the mouse and clicks",
        from: "mgr",
        to: "pc",
        actionLabel: "Move & click mouse",
        color: "#34d399",
        plain:
          "The Manager presses the click directly inside the Linux desktop. Anyone watching in the browser sees the cursor move live.",
        underHood: "docker exec → xdotool mousemove x y click 1",
      },
      {
        short: "Save receipt",
        title: "Action is saved in that PC's history",
        from: "mgr",
        to: "log",
        actionLabel: "Save to history",
        color: "#fbbf24",
        plain:
          "Finally, A2Compute writes a quick record of who clicked and when, so you can review every step later.",
        underHood: "Appends row to api/data/history/<pc>.db",
      },
    ],
  },
  {
    id: "backup-restore",
    tabLabel: "2. Time-Travel Backup",
    title: "How a Backup Restores Safely Without Breaking Apps",
    actors: [
      { id: "you", label: "You or AI", sub: "Clicks Restore" },
      { id: "mgr", label: "The Manager", sub: "Holds secret key" },
      { id: "safe", label: "Backup Safe", sub: "Encrypted files" },
      { id: "pc", label: "Virtual PC", sub: "Clean restart" },
    ],
    steps: [
      {
        short: "Pick backup",
        title: "You pick an earlier checkpoint",
        from: "you",
        to: "mgr",
        actionLabel: "Restore checkpoint",
        color: "#818cf8",
        plain:
          "If an experiment goes wrong, you pick any saved checkpoint and click Restore. The Manager locks the PC so two backups never collide.",
        underHood: "withSnapshotLock() queues concurrent snapshot jobs",
      },
      {
        short: "Pass one-time key",
        title: "The Manager leaves a one-time unlock note",
        from: "mgr",
        to: "safe",
        actionLabel: "One-time unlock key",
        color: "#fbbf24",
        plain:
          "Your backup key normally never lives inside the PC. For a restore, The Manager passes a one-time note into the locked safe and restarts the PC.",
        underHood: "Writes .pending_restore + .restore_key in 0700 volume",
      },
      {
        short: "Restore before boot",
        title: "Files are swapped before any apps open",
        from: "safe",
        to: "pc",
        actionLabel: "Restore cleanly",
        color: "#f472b6",
        plain:
          "Before the desktop or browser starts, a tiny startup script deletes the one-time key immediately and restores your files cleanly.",
        underHood: "PID 1 /snapshot_hook.sh → restic restore --delete",
      },
      {
        short: "Desktop ready",
        title: "PC boots fresh and notifies your browser",
        from: "pc",
        to: "you",
        actionLabel: "Back to normal!",
        color: "#34d399",
        plain:
          "The desktop starts up with your restored files intact, and your dashboard updates automatically.",
        underHood: "Broadcasts container:updated over WebSocket",
      },
    ],
  },
  {
    id: "schedule-run",
    tabLabel: "3. Scheduled Auto-Run",
    title: "How a Scheduled Task Wakes a PC, Runs, and Sleeps Again",
    actors: [
      { id: "clock", label: "Built-in Clock", sub: "Checks every 10s" },
      { id: "mgr", label: "The Manager", sub: "Wakes up PC" },
      { id: "pc", label: "Virtual PC", sub: "Runs your script" },
      { id: "log", label: "Run Report", sub: "Saves output" },
    ],
    steps: [
      {
        short: "Alarm rings",
        title: "The built-in timer sees a job is due",
        from: "clock",
        to: "mgr",
        actionLabel: "Time to run!",
        color: "#818cf8",
        plain:
          "Every 10 seconds, A2Compute checks if any daily, interval, or one-time schedule is ready to run.",
        underHood: "pcScheduler checks PcSchedules table",
      },
      {
        short: "Wake PC",
        title: "Sleeping PC turns on automatically",
        from: "mgr",
        to: "pc",
        actionLabel: "Start PC",
        color: "#34d399",
        plain:
          "If the computer was turned off or paused to save RAM, The Manager wakes it up automatically before running your script.",
        underHood: "resumeContainer() starts or unpauses Docker container",
      },
      {
        short: "Run task",
        title: "Your script runs and saves the results",
        from: "pc",
        to: "log",
        actionLabel: "Save output",
        color: "#38bdf8",
        plain:
          "A2Compute runs your Bash, Python, or Node code inside the PC and saves the printed output so you can inspect it later.",
        underHood: "Stores exit code & logs in PcScheduleRuns",
      },
      {
        short: "Turn off",
        title: "PC shuts down to save power and memory",
        from: "mgr",
        to: "pc",
        actionLabel: "Auto-shutdown",
        color: "#fbbf24",
        plain:
          "Once the job finishes (or after your chosen timer), A2Compute turns the PC back off so idle machines never waste resources.",
        underHood: "docker stop <pc> + notifies dashboard",
      },
    ],
  },
];

const activeStoryId = ref("ai-click");
const stepIdx = ref(0);
const playing = ref(false);
let timer = null;

const activeStory = computed(
  () => stories.find((s) => s.id === activeStoryId.value) || stories[0],
);

const currentStep = computed(
  () => activeStory.value.steps[stepIdx.value] || activeStory.value.steps[0],
);

function actorX(idx) {
  const start = 95;
  const end = 645;
  const count = activeStory.value.actors.length;
  return start + ((end - start) / (count - 1)) * idx;
}

function actorIndex(id) {
  return activeStory.value.actors.findIndex((a) => a.id === id);
}

const arcCoords = computed(() => {
  const fromI = Math.max(0, actorIndex(currentStep.value.from));
  const toI = Math.max(0, actorIndex(currentStep.value.to));
  const x1 = actorX(fromI);
  const x2 = actorX(toI);
  const goingRight = x2 >= x1;
  const yStart = goingRight ? 54 : 110;
  const ctrlY = goingRight ? 12 : 148;
  return { x1, x2, yStart, ctrlY, goingRight };
});

const activeArcPath = computed(() => {
  const { x1, x2, yStart, ctrlY } = arcCoords.value;
  return `M ${x1} ${yStart} Q ${(x1 + x2) / 2} ${ctrlY} ${x2} ${yStart}`;
});

const arcMidX = computed(() => (arcCoords.value.x1 + arcCoords.value.x2) / 2);
const arcLabelY = computed(() => (arcCoords.value.goingRight ? 26 : 138));

function isActorActive(id) {
  return currentStep.value.from === id || currentStep.value.to === id;
}

function stopAutoplay() {
  playing.value = false;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function selectStory(id) {
  stopAutoplay();
  activeStoryId.value = id;
  stepIdx.value = 0;
}

function prevStep() {
  stopAutoplay();
  if (stepIdx.value > 0) stepIdx.value--;
}

function nextStep() {
  stopAutoplay();
  if (stepIdx.value < activeStory.value.steps.length - 1) stepIdx.value++;
}

function jumpToStep(idx) {
  stopAutoplay();
  stepIdx.value = idx;
}

function toggleAutoplay() {
  if (playing.value) {
    stopAutoplay();
    return;
  }
  playing.value = true;
  if (stepIdx.value >= activeStory.value.steps.length - 1) {
    stepIdx.value = 0;
  }
  timer = setInterval(() => {
    stepIdx.value =
      stepIdx.value < activeStory.value.steps.length - 1 ? stepIdx.value + 1 : 0;
  }, 2600);
}

onBeforeUnmount(stopAutoplay);
</script>
