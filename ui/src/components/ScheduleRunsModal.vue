<!--
  Modal displaying execution history logs for a scheduled automation job.
-->
<template>
  <div
    v-if="schedule"
    class="sched-modal-backdrop"
    @click.self="emit('close')"
  >
    <div class="sched-modal sched-modal-wide" role="dialog" aria-modal="true">
      <div class="sched-modal-head">
        <div>
          <h2>Run Logs — {{ schedule.name }}</h2>
          <p class="sched-modal-sub">{{ timingLabel }}</p>
        </div>
        <button
          class="ui-circle-btn sm"
          @click="emit('close')"
          aria-label="Close"
        >
          <HugeiconsIcon :icon="Cancel01Icon" :size="14" />
        </button>
      </div>

      <div class="sched-runs-body">
        <div v-if="loading" class="sched-state">Loading runs…</div>
        <div v-else-if="runs.length === 0" class="sched-state">
          No executions recorded yet.
        </div>
        <div v-else class="sched-runs-list">
          <div v-for="r in runs" :key="r.id" class="sched-run-card">
            <div class="sched-run-top">
              <div class="sched-run-left">
                <span class="sched-pill" :class="'pill-' + statusClass(r.status)">
                  {{ r.status }}
                </span>
                <span class="sched-run-trigger">{{ r.triggeredBy }}</span>
                <span v-if="r.didStart" class="sched-run-flag">Started PC</span>
                <span v-if="r.didShutdown" class="sched-run-flag">Shut down PC</span>
                <span v-if="r.exitCode !== null" class="sched-run-flag mono">
                  exit {{ r.exitCode }}
                </span>
              </div>
              <span class="sched-run-time">{{ formatDate(r.startedAt) }}</span>
            </div>

            <div v-if="r.error" class="sched-last-err">
              <HugeiconsIcon :icon="AlertCircleIcon" :size="13" />
              <span>{{ r.error }}</span>
            </div>

            <pre v-if="r.output" class="sched-run-output"><code>{{ r.output }}</code></pre>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { HugeiconsIcon } from "@hugeicons/vue";
import { AlertCircleIcon, Cancel01Icon } from "@hugeicons/core-free-icons";

defineProps({
  schedule: { type: Object, default: null },
  timingLabel: { type: String, default: "" },
  runs: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  formatDate: { type: Function, required: true },
  statusClass: { type: Function, required: true },
});

const emit = defineEmits(["close"]);
</script>

<style scoped>
.sched-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.sched-modal {
  width: 100%;
  max-width: 720px;
  max-height: 88vh;
  overflow-y: auto;
  background: var(--bg-raised);
  border: 1px solid var(--border);
  border-radius: 14px;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.7);
}

.sched-modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--border-subtle);
}

.sched-modal-head h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--text);
}

.sched-modal-sub {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.sched-state {
  text-align: center;
  padding: 40px 20px;
  color: var(--muted);
  font-size: 13px;
}

.sched-runs-body {
  padding: 16px 20px 20px;
}

.sched-runs-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sched-run-card {
  background: var(--bg-inset);
  border: 1px solid var(--card-border);
  border-radius: 9px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sched-run-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.sched-run-left {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.sched-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.pill-ok {
  background: rgba(34, 197, 94, 0.14);
  color: #86efac;
  border: 1px solid rgba(34, 197, 94, 0.3);
}

.pill-fail {
  background: rgba(239, 68, 68, 0.14);
  color: #fca5a5;
  border: 1px solid rgba(239, 68, 68, 0.3);
}

.pill-running {
  background: rgba(59, 130, 246, 0.14);
  color: #93c5fd;
  border: 1px solid rgba(59, 130, 246, 0.3);
}

.pill-skip {
  background: rgba(245, 158, 11, 0.14);
  color: #fcd34d;
  border: 1px solid rgba(245, 158, 11, 0.3);
}

.sched-run-trigger {
  font-size: 11.5px;
  color: var(--muted);
}

.sched-run-flag {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 5px;
  background: var(--surface2);
  border: 1px solid var(--border);
  color: var(--text-secondary);
}

.mono {
  font-family: var(--font-ui);
}

.sched-run-time {
  font-size: 11.5px;
  color: var(--muted);
}

.sched-last-err {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: #fca5a5;
  background: rgba(239, 68, 68, 0.08);
  border: 1px solid rgba(239, 68, 68, 0.22);
  padding: 7px 10px;
  border-radius: 7px;
}

.sched-run-output {
  margin: 0;
  padding: 10px;
  border-radius: 7px;
  background: #050506;
  border: 1px solid var(--border-subtle);
  font-family: var(--font-ui);
  font-size: 12px;
  color: #d4d4d8;
  max-height: 180px;
  overflow: auto;
  white-space: pre-wrap;
}
</style>
