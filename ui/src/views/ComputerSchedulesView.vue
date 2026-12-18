<!--
  Per-PC Cron & Task Scheduler page (`/computer/:id/schedules`).
  Allows scheduling PC start times, optional shutdown times/durations,
  code execution (Bash, Python, Node.js) followed by automatic shutdown,
  and recurring intervals or standard 5-field cron expressions.
-->
<template>
  <div class="sched-page" v-if="agent">
    <!-- Top Header -->
    <PageHeader
      :back-to="`/computer/${agent.id}`"
      back-title="Back to computer"
      :crumbs="[
        { label: 'Computers', to: '/dashboard' },
        { label: agent.name, to: `/computer/${agent.id}` },
        { label: 'Schedules', icon: Calendar02Icon },
      ]"
      :count="!loading ? schedules.length : null"
    >
      <template #actions>
        <button
          class="ui-circle-btn"
          @click="loadSchedules(false)"
          :disabled="loading"
          title="Refresh"
          aria-label="Refresh schedules"
        >
          <HugeiconsIcon
            :icon="Refresh01Icon"
            :size="14"
            :class="{ spinning: loading }"
          />
        </button>

        <button
          v-if="canManage"
          class="ui-pill-btn primary"
          @click="openCreateModal"
        >
          <HugeiconsIcon :icon="Add01Icon" :size="13" />
          <span>New Schedule</span>
        </button>
      </template>
    </PageHeader>

    <!-- Body Shell: Left Sidebar + Scrollable Schedules Workspace -->
    <div class="sched-body-shell">
      <FleetSidebar
        v-model:collapsed="isSidebarCollapsed"
        @new-computer="showNewComputerModal = true"
        @open-ws-settings="openWsSettings()"
        @open-ws-settings-tab="openWsSettingsTab"
      />

      <div class="sched-scroll">
        <div class="sched-body">
      <div v-if="loading" class="sched-state">
        <span>Loading schedules…</span>
      </div>

      <div v-else-if="error" class="sched-state sched-error">{{ error }}</div>

      <div v-else-if="schedules.length === 0" class="sched-empty-card">
        <div class="sched-empty-icon">
          <HugeiconsIcon :icon="Calendar02Icon" :size="24" />
        </div>
        <h2>No schedules configured yet</h2>
        <p>
          Automate <strong>{{ agent.name }}</strong> to boot on a schedule, run
          Bash / Python / Node.js scripts, and automatically shut down afterward
          or on a recurring cron interval.
        </p>
        <button
          v-if="canManage"
          class="ui-pill-btn primary"
          @click="openCreateModal"
        >
          <HugeiconsIcon :icon="Add01Icon" :size="13" />
          <span>Create first schedule</span>
        </button>
      </div>

      <div v-else class="sched-list">
        <div
          v-for="item in schedules"
          :key="item.id"
          class="sched-card"
          :class="{ disabled: !item.enabled }"
        >
          <div class="sched-card-top">
            <div class="sched-card-title-wrap">
              <span class="sched-status-dot" :class="statusClass(item)" />
              <h3 class="sched-card-title">{{ item.name }}</h3>
              <span class="sched-pill" :class="'pill-' + statusClass(item)">
                {{ statusLabel(item) }}
              </span>
              <span class="sched-pill pill-neutral">
                {{ timingSummary(item) }}
              </span>
              <span
                v-if="item.codeLanguage !== 'none'"
                class="sched-pill pill-code"
              >
                <HugeiconsIcon :icon="CodeIcon" :size="11" />
                {{ langLabel(item.codeLanguage) }}
              </span>
            </div>

            <div class="sched-card-actions">
              <button
                v-if="canManage"
                class="ui-pill-btn sm"
                :disabled="busyId === item.id || item.lastStatus === 'running'"
                title="Trigger this schedule now"
                @click="triggerNow(item)"
              >
                <HugeiconsIcon :icon="PlayIcon" :size="12" />
                <span>Run now</span>
              </button>
              <button
                class="ui-pill-btn sm"
                title="View execution runs & output"
                @click="openRunsModal(item)"
              >
                <HugeiconsIcon :icon="TerminalIcon" :size="12" />
                <span>Logs ({{ item.runCount || 0 }})</span>
              </button>
              <button
                v-if="canManage"
                class="ui-pill-btn sm"
                :disabled="busyId === item.id"
                @click="toggleEnabled(item)"
              >
                {{ item.enabled ? "Pause" : "Enable" }}
              </button>
              <button
                v-if="canManage"
                class="ui-circle-btn sm"
                title="Edit schedule"
                aria-label="Edit schedule"
                @click="openEditModal(item)"
              >
                <HugeiconsIcon :icon="Edit02Icon" :size="13" />
              </button>
              <button
                v-if="canManage"
                class="ui-circle-btn sm danger"
                title="Delete schedule"
                aria-label="Delete schedule"
                :disabled="busyId === item.id"
                @click="confirmDelete(item)"
              >
                <HugeiconsIcon :icon="Delete01Icon" :size="13" />
              </button>
            </div>
          </div>

          <div class="sched-meta-grid">
            <div class="sched-meta-cell">
              <span class="sched-meta-label">Next Start</span>
              <span class="sched-meta-val">
                {{ item.nextRunAt ? formatDate(item.nextRunAt) : "—" }}
              </span>
            </div>
            <div class="sched-meta-cell">
              <span class="sched-meta-label">Shutdown Policy</span>
              <span class="sched-meta-val">{{ shutdownSummary(item) }}</span>
            </div>
            <div class="sched-meta-cell">
              <span class="sched-meta-label">Pending Shutdown</span>
              <span class="sched-meta-val">
                {{ item.pendingShutdownAt ? formatDate(item.pendingShutdownAt) : "—" }}
              </span>
            </div>
            <div class="sched-meta-cell">
              <span class="sched-meta-label">Last Run</span>
              <span class="sched-meta-val">
                <template v-if="item.lastRunAt">
                  {{ formatDate(item.lastRunAt) }}
                  <span
                    class="sched-inline-status"
                    :class="'st-' + item.lastStatus"
                  >
                    ({{ item.lastStatus }})
                  </span>
                </template>
                <template v-else>Never</template>
              </span>
            </div>
          </div>

          <div
            v-if="item.codeLanguage !== 'none' && item.code"
            class="sched-code-preview"
          >
            <div class="sched-code-preview-head">
              <span>{{ langLabel(item.codeLanguage) }} script</span>
              <span v-if="item.shutdownAfterCode" class="sched-after-tag">
                Auto-shutdown after completion
              </span>
            </div>
            <pre><code>{{ item.code }}</code></pre>
          </div>

          <div v-if="item.lastError" class="sched-last-err">
            <HugeiconsIcon :icon="AlertCircleIcon" :size="13" />
            <span>{{ item.lastError }}</span>
          </div>
        </div>
      </div>
        </div>
      </div>
    </div>

    <!-- Create / Edit Modal -->
    <div
      v-if="showEditor"
      class="sched-modal-backdrop"
      @click.self="closeEditor"
    >
      <div class="sched-modal">
        <div class="sched-modal-head">
          <h2>{{ editingId ? "Edit Schedule" : "New Schedule" }}</h2>
          <button class="ui-circle-btn sm" @click="closeEditor" aria-label="Close">
            <HugeiconsIcon :icon="Cancel01Icon" :size="14" />
          </button>
        </div>

        <form class="sched-form" @submit.prevent="saveSchedule">
          <div v-if="formError" class="sched-form-err">{{ formError }}</div>

          <label class="sched-field">
            <span class="sched-label">Schedule Name</span>
            <input
              v-model="form.name"
              type="text"
              class="sched-input"
              maxlength="100"
              placeholder="e.g. Nightly backup & shutdown"
              required
            />
          </label>

          <!-- Schedule Mode -->
          <div class="sched-field">
            <span class="sched-label">Recurrence</span>
            <div class="sched-seg">
              <button
                type="button"
                class="sched-seg-btn"
                :class="{ active: form.scheduleType === 'once' }"
                @click="form.scheduleType = 'once'"
              >
                One-time
              </button>
              <button
                type="button"
                class="sched-seg-btn"
                :class="{ active: form.scheduleType === 'interval' }"
                @click="form.scheduleType = 'interval'"
              >
                Repeat Interval
              </button>
              <button
                type="button"
                class="sched-seg-btn"
                :class="{ active: form.scheduleType === 'cron' }"
                @click="form.scheduleType = 'cron'"
              >
                Cron Expression
              </button>
            </div>
          </div>

          <!-- One-time timing -->
          <div v-if="form.scheduleType === 'once'" class="sched-row-2">
            <label class="sched-field">
              <span class="sched-label">Start Date &amp; Time</span>
              <input
                v-model="form.runAtLocal"
                type="datetime-local"
                class="sched-input"
              />
              <span class="sched-hint">
                Leave empty only if scheduling a standalone shutdown.
              </span>
            </label>
            <label class="sched-field">
              <span class="sched-label">Shutdown At (optional)</span>
              <input
                v-model="form.shutdownAtLocal"
                type="datetime-local"
                class="sched-input"
                :disabled="form.shutdownMode !== 'at'"
              />
              <span class="sched-hint">
                Available when Shutdown Policy is "Specific date &amp; time".
              </span>
            </label>
          </div>

          <!-- Interval timing -->
          <div v-else-if="form.scheduleType === 'interval'" class="sched-row-2">
            <div class="sched-field">
              <span class="sched-label">Repeat Every</span>
              <div class="sched-interval-row">
                <input
                  v-model.number="form.intervalValue"
                  type="number"
                  min="1"
                  max="10000"
                  class="sched-input"
                  required
                />
                <select v-model="form.intervalUnit" class="sched-select">
                  <option value="minutes">Minutes</option>
                  <option value="hours">Hours</option>
                  <option value="days">Days</option>
                </select>
              </div>
            </div>
            <label class="sched-field">
              <span class="sched-label">First Start (optional)</span>
              <input
                v-model="form.runAtLocal"
                type="datetime-local"
                class="sched-input"
              />
              <span class="sched-hint">Defaults to one interval from now.</span>
            </label>
          </div>

          <!-- Cron timing -->
          <div v-else class="sched-field">
            <span class="sched-label">
              Cron Expression
              <code class="sched-cron-fmt">min hour dom month dow</code>
            </span>
            <input
              v-model="form.cronExpression"
              type="text"
              class="sched-input mono"
              placeholder="0 9 * * 1-5"
              required
            />
            <div class="sched-presets">
              <button
                v-for="p in CRON_PRESETS"
                :key="p.expr"
                type="button"
                class="sched-preset-chip"
                @click="form.cronExpression = p.expr"
              >
                {{ p.label }}
              </button>
            </div>
            <div v-if="cronPreview.error" class="sched-cron-err">
              {{ cronPreview.error }}
            </div>
            <div v-else-if="cronPreview.upcoming.length" class="sched-cron-next">
              <span>Next runs:</span>
              <span
                v-for="dt in cronPreview.upcoming.slice(0, 3)"
                :key="dt"
                class="sched-cron-pill"
              >
                {{ formatDate(dt) }}
              </span>
            </div>
          </div>

          <!-- Optional Code Execution -->
          <div class="sched-section-divider" />

          <div class="sched-field">
            <span class="sched-label">Execute Code on Start (optional)</span>
            <div class="sched-seg seg-4">
              <button
                type="button"
                class="sched-seg-btn"
                :class="{ active: form.codeLanguage === 'none' }"
                @click="setCodeLanguage('none')"
              >
                None
              </button>
              <button
                type="button"
                class="sched-seg-btn"
                :class="{ active: form.codeLanguage === 'bash' }"
                :disabled="!canExec"
                @click="setCodeLanguage('bash')"
              >
                Bash
              </button>
              <button
                type="button"
                class="sched-seg-btn"
                :class="{ active: form.codeLanguage === 'python' }"
                :disabled="!canExec"
                @click="setCodeLanguage('python')"
              >
                Python 3
              </button>
              <button
                type="button"
                class="sched-seg-btn"
                :class="{ active: form.codeLanguage === 'node' }"
                :disabled="!canExec"
                @click="setCodeLanguage('node')"
              >
                Node.js
              </button>
            </div>
          </div>

          <label v-if="form.codeLanguage !== 'none'" class="sched-field">
            <span class="sched-label">{{ langLabel(form.codeLanguage) }} Code</span>
            <textarea
              v-model="form.code"
              rows="5"
              class="sched-textarea mono"
              :placeholder="codePlaceholder"
              required
            />
          </label>

          <!-- Shutdown Policy -->
          <div class="sched-field">
            <span class="sched-label">Shutdown Policy (optional)</span>
            <select v-model="form.shutdownMode" class="sched-select">
              <option value="none">Stay running (no automatic shutdown)</option>
              <option
                v-if="form.codeLanguage !== 'none'"
                value="after_code"
              >
                Shutdown immediately after code finishes
              </option>
              <option value="after_minutes">
                Shutdown after duration (minutes after start)
              </option>
              <option v-if="form.scheduleType === 'once'" value="at">
                Shutdown at specific date &amp; time
              </option>
            </select>
          </div>

          <label v-if="form.shutdownMode === 'after_minutes'" class="sched-field">
            <span class="sched-label">Shutdown After (minutes)</span>
            <input
              v-model.number="form.shutdownAfterMinutes"
              type="number"
              min="1"
              max="10080"
              class="sched-input"
              placeholder="e.g. 60"
              required
            />
          </label>

          <label class="sched-check-row">
            <input type="checkbox" v-model="form.enabled" />
            <span>Enable schedule immediately</span>
          </label>

          <div class="sched-modal-actions">
            <button type="button" class="ui-pill-btn" @click="closeEditor">
              Cancel
            </button>
            <button
              type="submit"
              class="ui-pill-btn primary"
              :disabled="saving"
            >
              {{ saving ? "Saving…" : editingId ? "Save Changes" : "Create Schedule" }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Run History Modal -->
    <ScheduleRunsModal
      :schedule="runsSchedule"
      :timing-label="runsSchedule ? timingSummary(runsSchedule) : ''"
      :runs="runs"
      :loading="runsLoading"
      :format-date="formatDate"
      :status-class="runClass"
      @close="runsSchedule = null"
    />

    <NewComputerModal
      v-if="authStore.isOwner"
      v-model="showNewComputerModal"
      @batch-start="onBatchStart"
    />
    <WorkspaceSettingsModal
      v-if="authStore.isOwner"
      v-model="showWsSettingsModal"
      :initial-tab="wsSettingsTab"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useSidebarStore } from "../stores/useSidebarStore.js";
import { useConfirm } from "../helpers/useConfirm.js";
import {
  createScheduleApi,
  deleteScheduleApi,
  listScheduleRunsApi,
  listSchedulesApi,
  runScheduleNowApi,
  updateScheduleApi,
  validateCronApi,
} from "../helpers/fleetApi.js";
import { HugeiconsIcon } from "@hugeicons/vue";
import PageHeader from "../components/PageHeader.vue";
import FleetSidebar from "../components/FleetSidebar.vue";
import NewComputerModal from "../components/NewComputerModal.vue";
import WorkspaceSettingsModal from "../components/WorkspaceSettingsModal.vue";
import ScheduleRunsModal from "../components/ScheduleRunsModal.vue";
import {
  Add01Icon,
  AlertCircleIcon,
  Calendar02Icon,
  Cancel01Icon,
  CodeIcon,
  Delete01Icon,
  Edit02Icon,
  PlayIcon,
  Refresh01Icon,
  TerminalIcon,
} from "@hugeicons/core-free-icons";

const props = defineProps({ id: String });
const containerStore = useContainerStore();
const authStore = useAuthStore();
const toastStore = useToastStore();
const sidebarStore = useSidebarStore();
const { show: confirmDialog } = useConfirm();

const isSidebarCollapsed = sidebarStore.isCollapsed;
const showNewComputerModal = ref(false);
const showWsSettingsModal = ref(false);
const wsSettingsTab = ref("workspace");

function openWsSettings(tab = "workspace") {
  wsSettingsTab.value = tab;
  showWsSettingsModal.value = true;
}

function openWsSettingsTab(tab) {
  openWsSettings(tab);
}

function onBatchStart({ total, name }) {
  toastStore.add({
    id: "creation-batch",
    title: name ? `Creating "${name}"` : "Creating computers",
    subtitle: `0 / ${total} ready`,
    type: "progress",
    duration: 5000,
  });
}

const agent = computed(() => containerStore.getContainer(props.id));
const containerName = computed(() => agent.value?.name || props.id);
const canManage = computed(() =>
  agent.value ? authStore.hasPermission(agent.value, "pc:lifecycle") : false,
);
const canExec = computed(() =>
  agent.value ? authStore.hasPermission(agent.value, "pc:exec") : false,
);

const schedules = ref([]);
const loading = ref(true);
const error = ref("");
const busyId = ref(null);

const showEditor = ref(false);
const editingId = ref(null);
const saving = ref(false);
const formError = ref("");

const runsSchedule = ref(null);
const runs = ref([]);
const runsLoading = ref(false);

const CRON_PRESETS = [
  { label: "Every 15m", expr: "*/15 * * * *" },
  { label: "Hourly", expr: "0 * * * *" },
  { label: "Daily 09:00", expr: "0 9 * * *" },
  { label: "Weekdays 09:00", expr: "0 9 * * 1-5" },
  { label: "Mon 08:00", expr: "0 8 * * 1" },
];

const form = ref(makeDefaultForm());
const cronPreview = ref({ valid: false, error: "", upcoming: [] });
let cronDebounce = null;
let pollTimer = null;

function toLocalInputValue(dateLike) {
  if (!dateLike) return "";
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function makeDefaultForm() {
  const soon = new Date(Date.now() + 10 * 60_000);
  return {
    name: "",
    scheduleType: "once",
    runAtLocal: toLocalInputValue(soon),
    shutdownAtLocal: "",
    intervalValue: 60,
    intervalUnit: "minutes",
    cronExpression: "0 9 * * 1-5",
    codeLanguage: "none",
    code: "",
    shutdownMode: "none",
    shutdownAfterMinutes: 60,
    enabled: true,
  };
}

const codePlaceholder = computed(() => {
  if (form.value.codeLanguage === "python") {
    return "import datetime\nprint('Job ran at', datetime.datetime.now())";
  }
  if (form.value.codeLanguage === "node") {
    return "console.log('Job ran at', new Date().toISOString());";
  }
  return "#!/bin/bash\necho \"Running scheduled task...\"\ndate";
});

function setCodeLanguage(lang) {
  form.value.codeLanguage = lang;
  if (lang === "none" && form.value.shutdownMode === "after_code") {
    form.value.shutdownMode = "none";
  }
}

watch(
  () => form.value.scheduleType,
  (next) => {
    if (next !== "once" && form.value.shutdownMode === "at") {
      form.value.shutdownMode = "none";
    }
    if (next === "cron") {
      validateCronDebounced(form.value.cronExpression);
    }
  },
);

watch(
  () => form.value.cronExpression,
  (expr) => {
    if (form.value.scheduleType === "cron" && showEditor.value) {
      validateCronDebounced(expr);
    }
  },
);

function validateCronDebounced(expr) {
  clearTimeout(cronDebounce);
  cronDebounce = setTimeout(async () => {
    const trimmed = String(expr || "").trim();
    if (!trimmed) {
      cronPreview.value = { valid: false, error: "", upcoming: [] };
      return;
    }
    try {
      const res = await validateCronApi(agent.value?.hostname, trimmed);
      cronPreview.value = {
        valid: Boolean(res.valid),
        error: res.error || "",
        upcoming: res.upcoming || [],
      };
    } catch (err) {
      cronPreview.value = { valid: false, error: err.message, upcoming: [] };
    }
  }, 240);
}

async function loadSchedules(silent = false) {
  const isSilent = silent === true;
  if (!isSilent) loading.value = true;
  error.value = "";
  try {
    const res = await listSchedulesApi(agent.value?.hostname, containerName.value);
    schedules.value = res.schedules || [];
  } catch (err) {
    if (!isSilent) error.value = err.message || "Failed to load schedules";
  } finally {
    if (!isSilent) loading.value = false;
  }
}

function openCreateModal() {
  editingId.value = null;
  form.value = makeDefaultForm();
  formError.value = "";
  cronPreview.value = { valid: false, error: "", upcoming: [] };
  showEditor.value = true;
}

function openEditModal(item) {
  editingId.value = item.id;
  formError.value = "";

  let intervalValue = item.intervalMinutes || 60;
  let intervalUnit = "minutes";
  if (intervalValue % 1440 === 0) {
    intervalValue = intervalValue / 1440;
    intervalUnit = "days";
  } else if (intervalValue % 60 === 0) {
    intervalValue = intervalValue / 60;
    intervalUnit = "hours";
  }

  let shutdownMode = "none";
  if (item.shutdownAfterCode) shutdownMode = "after_code";
  else if (item.shutdownAfterMinutes) shutdownMode = "after_minutes";
  else if (item.shutdownAt && item.scheduleType === "once") shutdownMode = "at";

  form.value = {
    name: item.name,
    scheduleType: item.scheduleType,
    runAtLocal: toLocalInputValue(item.runAt),
    shutdownAtLocal: toLocalInputValue(item.shutdownAt),
    intervalValue,
    intervalUnit,
    cronExpression: item.cronExpression || "0 9 * * 1-5",
    codeLanguage: item.codeLanguage || "none",
    code: item.code || "",
    shutdownMode,
    shutdownAfterMinutes: item.shutdownAfterMinutes || 60,
    enabled: Boolean(item.enabled),
  };

  showEditor.value = true;
  if (item.scheduleType === "cron") {
    validateCronDebounced(form.value.cronExpression);
  }
}

function closeEditor() {
  showEditor.value = false;
  editingId.value = null;
  formError.value = "";
}

async function saveSchedule() {
  if (saving.value) return;
  formError.value = "";

  const f = form.value;
  const mult = f.intervalUnit === "days" ? 1440 : f.intervalUnit === "hours" ? 60 : 1;

  const payload = {
    name: f.name.trim(),
    enabled: f.enabled,
    scheduleType: f.scheduleType,
    cronExpression: f.scheduleType === "cron" ? f.cronExpression.trim() : null,
    intervalMinutes:
      f.scheduleType === "interval" ? Math.max(1, Math.round(Number(f.intervalValue || 1) * mult)) : null,
    runAt: f.runAtLocal ? new Date(f.runAtLocal).toISOString() : null,
    shutdownAt:
      f.scheduleType === "once" && f.shutdownMode === "at" && f.shutdownAtLocal
        ? new Date(f.shutdownAtLocal).toISOString()
        : null,
    shutdownAfterMinutes:
      f.shutdownMode === "after_minutes" ? Number(f.shutdownAfterMinutes || 0) : null,
    codeLanguage: f.codeLanguage,
    code: f.codeLanguage === "none" ? "" : f.code,
    shutdownAfterCode: f.codeLanguage !== "none" && f.shutdownMode === "after_code",
  };

  saving.value = true;
  try {
    if (editingId.value) {
      await updateScheduleApi(
        agent.value?.hostname,
        containerName.value,
        editingId.value,
        payload,
      );
      toastStore.add({ title: "Schedule updated", type: "success", duration: 2500 });
    } else {
      await createScheduleApi(agent.value?.hostname, containerName.value, payload);
      toastStore.add({ title: "Schedule created", type: "success", duration: 2500 });
    }
    closeEditor();
    await loadSchedules(true);
  } catch (err) {
    formError.value = err.message || "Failed to save schedule";
  } finally {
    saving.value = false;
  }
}

async function toggleEnabled(item) {
  busyId.value = item.id;
  try {
    await updateScheduleApi(agent.value?.hostname, containerName.value, item.id, {
      enabled: !item.enabled,
    });
    await loadSchedules(true);
  } catch (err) {
    toastStore.add({ title: err.message || "Failed to toggle schedule", type: "error" });
  } finally {
    busyId.value = null;
  }
}

async function triggerNow(item) {
  busyId.value = item.id;
  try {
    await runScheduleNowApi(agent.value?.hostname, containerName.value, item.id);
    toastStore.add({
      title: `Running "${item.name}"…`,
      type: "info",
      duration: 2800,
    });
    setTimeout(() => loadSchedules(true), 1200);
  } catch (err) {
    toastStore.add({ title: err.message || "Failed to trigger schedule", type: "error" });
  } finally {
    busyId.value = null;
  }
}

async function confirmDelete(item) {
  const ok = await confirmDialog({
    title: "Delete schedule",
    message: `Remove "${item.name}" from ${containerName.value}?`,
    confirmLabel: "Delete",
    type: "danger",
  });
  if (!ok) return;

  busyId.value = item.id;
  try {
    await deleteScheduleApi(agent.value?.hostname, containerName.value, item.id);
    toastStore.add({ title: "Schedule deleted", type: "success", duration: 2200 });
    await loadSchedules(true);
  } catch (err) {
    toastStore.add({ title: err.message || "Failed to delete schedule", type: "error" });
  } finally {
    busyId.value = null;
  }
}

async function openRunsModal(item) {
  runsSchedule.value = item;
  runsLoading.value = true;
  runs.value = [];
  try {
    const res = await listScheduleRunsApi(
      agent.value?.hostname,
      containerName.value,
      item.id,
    );
    runs.value = res.runs || [];
  } catch (err) {
    toastStore.add({ title: err.message || "Failed to load run logs", type: "error" });
  } finally {
    runsLoading.value = false;
  }
}

// --- Formatting helpers ---

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function langLabel(lang) {
  if (lang === "bash") return "Bash";
  if (lang === "python") return "Python 3";
  if (lang === "node") return "Node.js";
  return "None";
}

function timingSummary(item) {
  if (item.scheduleType === "cron") return `Cron: ${item.cronExpression}`;
  if (item.scheduleType === "interval") {
    const m = item.intervalMinutes || 0;
    if (m % 1440 === 0) return `Every ${m / 1440}d`;
    if (m % 60 === 0) return `Every ${m / 60}h`;
    return `Every ${m}m`;
  }
  return "One-time";
}

function shutdownSummary(item) {
  if (item.shutdownAfterCode && item.codeLanguage !== "none") {
    return "After code finishes";
  }
  if (item.shutdownAfterMinutes) {
    return `After ${item.shutdownAfterMinutes} min`;
  }
  if (item.shutdownAt) {
    return `At ${formatDate(item.shutdownAt)}`;
  }
  return "Stay running";
}

function statusClass(item) {
  if (item.lastStatus === "running") return "running";
  if (!item.enabled) return "paused";
  if (!item.nextRunAt && !item.pendingShutdownAt) return "paused";
  return "active";
}

function statusLabel(item) {
  if (item.lastStatus === "running") return "Running";
  if (!item.enabled) return item.scheduleType === "once" && item.runCount > 0 ? "Completed" : "Paused";
  return "Active";
}

function runClass(status) {
  if (status === "running") return "running";
  if (status === "success") return "active";
  return "error";
}

onMounted(() => {
  loadSchedules();
  pollTimer = setInterval(() => loadSchedules(true), 10_000);
});

onBeforeUnmount(() => {
  clearTimeout(cronDebounce);
  if (pollTimer) clearInterval(pollTimer);
});
</script>

<style src="../assets/css/ComputerSchedulesView.css" scoped></style>
