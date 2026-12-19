<!--
  Computer Telemetry & Logs page (`/computer/:id/usage`).
  Maintains the left-hand MiniVNC + Info sidebar and renders a full-bleed,
  monochrome architectural observability grid (color reserved strictly for the
  CPU and Memory ring gauges) plus a filterable live container log stream.
-->
<template>
  <div class="usage-page" v-if="agent">
    <!-- Top Header -->
    <header class="usage-header">
      <button
        class="usage-back-btn"
        @click="router.push(`/computer/${agent.id}`)"
        title="Back"
      >
        <HugeiconsIcon :icon="ArrowLeft01Icon" :size="15" />
      </button>

      <div class="usage-breadcrumb">
        <span class="usage-name">{{ agent.name }}</span>
        <span class="usage-sep">/</span>
        <span class="usage-tab">Usage</span>
      </div>

      <div class="usage-header-right">
        <span class="usage-status-pill">
          <i class="usage-status-dot" :class="statusClass" />
          <span>{{ statusLabel }}</span>
        </span>

        <div class="usage-interval-group" role="group" aria-label="Sample interval">
          <button
            v-for="sec in [2, 5, 10]"
            :key="sec"
            type="button"
            class="usage-interval-btn"
            :class="{ active: pollSeconds === sec }"
            @click="setPollInterval(sec)"
          >
            {{ sec }}s
          </button>
        </div>

        <button
          type="button"
          class="usage-ctrl-btn"
          :class="{ paused: isPaused }"
          :title="isPaused ? 'Resume live polling' : 'Pause live polling'"
          @click="togglePause"
        >
          <HugeiconsIcon :icon="isPaused ? PlayIcon : PauseIcon" :size="11" />
          <span>{{ isPaused ? "Paused" : "Live" }}</span>
        </button>

        <button
          type="button"
          class="usage-icon-btn"
          title="Reset chart history"
          @click="resetHistory"
        >
          <HugeiconsIcon :icon="Refresh01Icon" :size="13" />
        </button>
      </div>
    </header>

    <!-- Main body -->
    <div class="usage-body">
      <!-- Left column: mini VNC + container info (maintained) -->
      <aside class="usage-sidebar">
        <div class="usage-mini-vnc-wrap">
          <MiniVnc
            v-if="agent.port && !agent.pending && agent.type !== 'terminal'"
            :hostname="agent.hostname"
            :port="agent.port"
            :password="agent.password"
            :container-name="agent.containerId || agent.name"
          />
          <div v-else class="usage-vnc-placeholder">
            <HugeiconsIcon :icon="ComputerIcon" :size="32" color="#3f3f46" />
            <span>{{
              agent.type === "terminal" ? "Terminal" : "Not available"
            }}</span>
          </div>
        </div>

        <div class="usage-info-card">
          <div class="usage-info-row">
            <span class="usage-info-key">Name</span>
            <span class="usage-info-val">{{ agent.name }}</span>
          </div>
          <div class="usage-info-row">
            <span class="usage-info-key">Type</span>
            <span class="usage-info-val">{{ agent.type }}</span>
          </div>
          <div class="usage-info-row">
            <span class="usage-info-key">VNC Port</span>
            <span class="usage-info-val">{{ agent.port || "—" }}</span>
          </div>
          <div class="usage-info-row">
            <span class="usage-info-key">Term Port</span>
            <span class="usage-info-val">{{ agent.termPort || "—" }}</span>
          </div>
          <div class="usage-info-row">
            <span class="usage-info-key">Resolution</span>
            <span class="usage-info-val">{{
              agent.width && agent.height
                ? `${agent.width}×${agent.height}`
                : "—"
            }}</span>
          </div>
          <div class="usage-info-row">
            <span class="usage-info-key">PIDs</span>
            <span class="usage-info-val">{{ latestStats?.pids ?? "—" }}</span>
          </div>
        </div>
      </aside>

      <!-- Right column: Full-bleed Monochrome Observability Grid -->
      <main class="usage-main">
        <div v-if="statsError" class="usage-error">
          <HugeiconsIcon :icon="Alert01Icon" :size="14" />
          <span>{{ statsError }}</span>
          <button type="button" class="usage-retry-btn" @click="fetchStats">
            Retry
          </button>
        </div>

        <div class="usage-bento">
          <!-- Row 1: Primary Compute Panels (CPU & Memory) -->
          <div class="bento-row bento-row-primary">
            <!-- CPU Panel -->
            <section class="bento-panel">
              <div class="panel-head">
                <div class="panel-title-wrap">
                  <span class="panel-icon">
                    <HugeiconsIcon :icon="CpuIcon" :size="14" />
                  </span>
                  <div class="panel-title-col">
                    <div class="panel-title-row">
                      <span class="panel-title">CPU Usage</span>
                      <span class="panel-tag">{{ cpuPressureLabel }}</span>
                    </div>
                    <span class="panel-sub">Container compute utilization</span>
                  </div>
                </div>

                <!-- Ring Gauge (Color accent) -->
                <div class="ring-gauge" aria-label="CPU gauge">
                  <svg viewBox="0 0 46 46">
                    <circle cx="23" cy="23" r="19" class="ring-track" />
                    <circle
                      cx="23"
                      cy="23"
                      r="19"
                      class="ring-fill"
                      :class="ringTone(currentCpu, 'cpu')"
                      :stroke-dasharray="RING_CIRC"
                      :stroke-dashoffset="ringOffset(currentCpu)"
                    />
                  </svg>
                  <span class="ring-pct">{{ Math.round(currentCpu) }}%</span>
                </div>
              </div>

              <div class="panel-kpi-bar">
                <div class="panel-kpi">
                  {{ currentCpu.toFixed(1) }}<span class="panel-unit">%</span>
                </div>
                <div class="panel-stat-strip">
                  <div class="pstat">
                    <span class="pstat-k">Avg</span>
                    <span class="pstat-v">{{ avgVal(history.cpu).toFixed(1) }}%</span>
                  </div>
                  <div class="pstat">
                    <span class="pstat-k">Peak</span>
                    <span class="pstat-v">{{ maxVal(history.cpu).toFixed(1) }}%</span>
                  </div>
                  <div class="pstat">
                    <span class="pstat-k">Window</span>
                    <span class="pstat-v">{{ history.cpu.length }}/{{ HISTORY_LEN }}</span>
                  </div>
                </div>
              </div>

              <div class="panel-chart-wrap">
                <SparklineChart
                  label="CPU"
                  :data="history.cpu"
                  color="#a1a1aa"
                  unit="%"
                  :soft-max="100"
                  fill-height
                />
              </div>
            </section>

            <!-- Memory Panel -->
            <section class="bento-panel">
              <div class="panel-head">
                <div class="panel-title-wrap">
                  <span class="panel-icon">
                    <HugeiconsIcon :icon="DatabaseIcon" :size="14" />
                  </span>
                  <div class="panel-title-col">
                    <div class="panel-title-row">
                      <span class="panel-title">Memory</span>
                      <span class="panel-tag">{{ memPressureLabel }}</span>
                    </div>
                    <span class="panel-sub mono">
                      {{ formatBytes(currentMemUsed) }} / {{ memLimit > 0 ? formatBytes(memLimit) : "—" }}
                    </span>
                  </div>
                </div>

                <!-- Ring Gauge (Color accent) -->
                <div class="ring-gauge" aria-label="Memory gauge">
                  <svg viewBox="0 0 46 46">
                    <circle cx="23" cy="23" r="19" class="ring-track" />
                    <circle
                      cx="23"
                      cy="23"
                      r="19"
                      class="ring-fill"
                      :class="ringTone(currentMemPerc, 'mem')"
                      :stroke-dasharray="RING_CIRC"
                      :stroke-dashoffset="ringOffset(currentMemPerc)"
                    />
                  </svg>
                  <span class="ring-pct">{{ Math.round(currentMemPerc) }}%</span>
                </div>
              </div>

              <div class="panel-kpi-bar">
                <div class="panel-kpi">
                  {{ formatBytes(currentMemUsed) }}
                </div>
                <div class="panel-stat-strip">
                  <div class="pstat">
                    <span class="pstat-k">Used</span>
                    <span class="pstat-v">{{ currentMemPerc.toFixed(1) }}%</span>
                  </div>
                  <div class="pstat">
                    <span class="pstat-k">Peak</span>
                    <span class="pstat-v">{{ formatBytes(maxVal(history.memUsed)) }}</span>
                  </div>
                </div>
              </div>

              <div class="panel-meter-track" aria-hidden="true">
                <div
                  class="panel-meter-fill"
                  :style="{ width: Math.min(currentMemPerc, 100) + '%' }"
                />
              </div>

              <div class="panel-chart-wrap">
                <SparklineChart
                  label="Memory"
                  :data="history.memPerc"
                  color="#a1a1aa"
                  unit="%"
                  :soft-max="100"
                  fill-height
                />
              </div>
            </section>
          </div>

          <!-- Row 2: Secondary I/O & Process Panels -->
          <div class="bento-row bento-row-secondary">
            <!-- Network I/O -->
            <section class="bento-panel">
              <div class="panel-head compact">
                <div class="panel-title-wrap">
                  <span class="panel-icon sm">
                    <HugeiconsIcon :icon="Wifi01Icon" :size="13" />
                  </span>
                  <span class="panel-title">Network I/O</span>
                </div>
                <span class="panel-rate">{{ formatRate(netRxRate + netTxRate) }}</span>
              </div>

              <div class="io-metrics-row">
                <div class="io-metric">
                  <span class="io-label">
                    <i class="series-swatch solid" />
                    Inbound
                  </span>
                  <span class="io-val">{{ formatBytes(lastVal(history.netIn)) }}</span>
                  <span class="io-sub">{{ formatRate(netRxRate) }}</span>
                </div>
                <div class="io-metric">
                  <span class="io-label">
                    <i class="series-swatch dashed" />
                    Outbound
                  </span>
                  <span class="io-val">{{ formatBytes(lastVal(history.netOut)) }}</span>
                  <span class="io-sub">{{ formatRate(netTxRate) }}</span>
                </div>
              </div>

              <div class="panel-chart-wrap">
                <SparklineChart
                  :series="[
                    { key: 'rx', label: 'RX', data: history.netIn, color: '#d4d4d8' },
                    { key: 'tx', label: 'TX', data: history.netOut, color: '#71717a', dashed: true },
                  ]"
                  :format-value="formatBytes"
                  fill-height
                />
              </div>
            </section>

            <!-- Block Disk I/O -->
            <section class="bento-panel">
              <div class="panel-head compact">
                <div class="panel-title-wrap">
                  <span class="panel-icon sm">
                    <HugeiconsIcon :icon="HardDriveIcon" :size="13" />
                  </span>
                  <span class="panel-title">Block I/O</span>
                </div>
                <span class="panel-rate">{{ formatRate(blkReadRate + blkWriteRate) }}</span>
              </div>

              <div class="io-metrics-row">
                <div class="io-metric">
                  <span class="io-label">
                    <i class="series-swatch solid" />
                    Read
                  </span>
                  <span class="io-val">{{ formatBytes(lastVal(history.blockRead)) }}</span>
                  <span class="io-sub">{{ formatRate(blkReadRate) }}</span>
                </div>
                <div class="io-metric">
                  <span class="io-label">
                    <i class="series-swatch dashed" />
                    Write
                  </span>
                  <span class="io-val">{{ formatBytes(lastVal(history.blockWrite)) }}</span>
                  <span class="io-sub">{{ formatRate(blkWriteRate) }}</span>
                </div>
              </div>

              <div class="panel-chart-wrap">
                <SparklineChart
                  :series="[
                    { key: 'r', label: 'Read', data: history.blockRead, color: '#d4d4d8' },
                    { key: 'w', label: 'Write', data: history.blockWrite, color: '#71717a', dashed: true },
                  ]"
                  :format-value="formatBytes"
                  fill-height
                />
              </div>
            </section>

            <!-- Processes -->
            <section class="bento-panel">
              <div class="panel-head compact">
                <div class="panel-title-wrap">
                  <span class="panel-icon sm">
                    <HugeiconsIcon :icon="Activity01Icon" :size="13" />
                  </span>
                  <span class="panel-title">Processes</span>
                </div>
                <span class="panel-rate">{{ Math.round(lastVal(history.pids)) }} PIDs</span>
              </div>

              <div class="io-metrics-row tri">
                <div class="io-metric">
                  <span class="io-label">Min</span>
                  <span class="io-val">{{ Math.round(minVal(history.pids)) }}</span>
                </div>
                <div class="io-metric">
                  <span class="io-label">Avg</span>
                  <span class="io-val">{{ Math.round(avgVal(history.pids)) }}</span>
                </div>
                <div class="io-metric">
                  <span class="io-label">Peak</span>
                  <span class="io-val">{{ Math.round(maxVal(history.pids)) }}</span>
                </div>
              </div>

              <div class="panel-chart-wrap">
                <SparklineChart
                  label="PIDs"
                  :data="history.pids"
                  color="#a1a1aa"
                  :format-value="(v) => Math.round(v).toString()"
                  fill-height
                />
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>

    <!-- Bottom Live Log Stream Panel -->
    <section class="usage-logs" :class="{ expanded: logsExpanded }">
      <div class="usage-logs-header">
        <div class="usage-logs-left">
          <span class="usage-logs-title">
            <HugeiconsIcon :icon="TerminalIcon" :size="13" />
            <span>Container Logs</span>
          </span>
          <span class="log-count-pill">{{ filteredLogs.length }}</span>
          <span v-if="stderrCount > 0" class="log-err-pill">
            {{ stderrCount }} stderr
          </span>
        </div>

        <div class="usage-logs-controls">
          <div class="log-filter-pills" role="group" aria-label="Stream filter">
            <button
              v-for="f in ['all', 'stdout', 'stderr']"
              :key="f"
              type="button"
              class="log-filter-btn"
              :class="{ active: logFilter === f }"
              @click="logFilter = f"
            >
              {{ f === "all" ? "All" : f === "stdout" ? "OUT" : "ERR" }}
            </button>
          </div>

          <div class="log-search-wrap">
            <HugeiconsIcon :icon="Search01Icon" :size="11" class="log-search-ico" />
            <input
              v-model="logSearch"
              type="text"
              class="log-search-input"
              placeholder="Filter logs…"
            />
          </div>

          <button
            type="button"
            class="log-tool-btn"
            :class="{ active: autoScroll }"
            title="Toggle auto-scroll"
            @click="toggleAutoScroll"
          >
            Auto-scroll
          </button>

          <button
            type="button"
            class="log-tool-btn"
            :disabled="filteredLogs.length === 0"
            title="Copy visible logs"
            @click="copyLogs"
          >
            <HugeiconsIcon :icon="copiedLogs ? Tick01Icon : Copy01Icon" :size="11" />
            <span>{{ copiedLogs ? "Copied" : "Copy" }}</span>
          </button>

          <button
            type="button"
            class="log-tool-btn"
            title="Clear logs"
            @click="logLines = []"
          >
            <HugeiconsIcon :icon="Cancel01Icon" :size="11" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            class="log-tool-btn"
            :title="logsExpanded ? 'Restore log height' : 'Expand log panel'"
            @click="logsExpanded = !logsExpanded"
          >
            <HugeiconsIcon
              :icon="logsExpanded ? ArrowDown01Icon : ArrowUp01Icon"
              :size="12"
            />
          </button>
        </div>
      </div>

      <div class="usage-log-body" ref="logEl" @scroll="onLogScroll">
        <div
          v-for="(entry, i) in filteredLogs"
          :key="i"
          class="usage-log-line"
          :class="entry.stream === 'stderr' ? 'log-stderr' : 'log-stdout'"
        >
          <span class="log-ts">{{ entry.ts }}</span>
          <span class="log-stream">{{
            entry.stream === "stderr" ? "ERR" : "OUT"
          }}</span>
          <span class="log-text">{{ entry.text }}</span>
        </div>
        <div v-if="filteredLogs.length === 0" class="usage-log-empty">
          {{
            logLines.length === 0
              ? "Waiting for log output…"
              : "No log lines match the current filter."
          }}
        </div>
      </div>
    </section>
  </div>

  <div v-else class="usage-not-found">
    <p>Computer not found.</p>
    <button @click="router.push('/dashboard')">Back to fleet</button>
  </div>
</template>

<script setup>
import {
  ref,
  computed,
  onMounted,
  onBeforeUnmount,
  nextTick,
  watch,
} from "vue";
import { useRouter } from "vue-router";
import { useContainerStore } from "../stores/useContainerStore.js";
import { apiFetch, getBrowserSessionToken } from "../helpers/fleetApi.js";
import { resolveApiBase } from "../helpers/utils.js";
import MiniVnc from "../components/MiniVnc.vue";
import SparklineChart from "../components/SparklineChart.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Activity01Icon,
  Alert01Icon,
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  ComputerIcon,
  Copy01Icon,
  CpuIcon,
  DatabaseIcon,
  HardDriveIcon,
  PauseIcon,
  PlayIcon,
  Refresh01Icon,
  Search01Icon,
  TerminalIcon,
  Tick01Icon,
  Wifi01Icon,
} from "@hugeicons/core-free-icons";

const props = defineProps({ id: String });
const router = useRouter();
const containerStore = useContainerStore();

const agent = computed(() => containerStore.getContainer(props.id));
const apiBase = computed(() => resolveApiBase(agent.value?.hostname));
const identifier = computed(
  () => agent.value?.containerId || agent.value?.name || "",
);

// --- Ring Gauge Math ---
const RING_R = 19;
const RING_CIRC = 2 * Math.PI * RING_R;

function ringOffset(pct) {
  const clamped = Math.min(Math.max(pct || 0, 0), 100);
  return RING_CIRC * (1 - clamped / 100);
}

function ringTone(pct, kind) {
  if (pct >= 85) return "tone-danger";
  if (pct >= 60) return "tone-warn";
  return kind === "cpu" ? "tone-emerald" : "tone-indigo";
}

// --- Stats Polling & History ---
const HISTORY_LEN = 40;
const pollSeconds = ref(2);
const isPaused = ref(false);
const statsError = ref("");
const latestStats = ref(null);
const memLimit = ref(0);

const history = ref({
  cpu: [],
  memPerc: [],
  memUsed: [],
  netIn: [],
  netOut: [],
  blockRead: [],
  blockWrite: [],
  pids: [],
});

function push(key, value) {
  const arr = history.value[key];
  arr.push(value);
  if (arr.length > HISTORY_LEN) arr.shift();
}

function resetHistory() {
  for (const k of Object.keys(history.value)) {
    history.value[k] = [];
  }
  fetchStats();
}

function parsePerc(str) {
  return parseFloat(str) || 0;
}

function parseByteStr(str) {
  if (!str) return 0;
  const m = str.trim().match(/^([\d.]+)\s*(B|kB|MB|GB|KiB|MiB|GiB|TiB)?/i);
  if (!m) return 0;
  const v = parseFloat(m[1]);
  const u = (m[2] || "B").toLowerCase();
  const map = {
    b: 1,
    kb: 1e3,
    mb: 1e6,
    gb: 1e9,
    kib: 1024,
    mib: 2 ** 20,
    gib: 2 ** 30,
    tib: 2 ** 40,
  };
  return v * (map[u] ?? 1);
}

function parseMemUsage(str) {
  if (!str) return [0, 0];
  const parts = str.split("/").map((s) => s.trim());
  return [parseByteStr(parts[0]), parseByteStr(parts[1] || "0")];
}

function parseIoPair(str) {
  if (!str) return [0, 0];
  const parts = str.split("/").map((s) => s.trim());
  return [parseByteStr(parts[0]), parseByteStr(parts[1] || "0")];
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KiB", "MiB", "GiB", "TiB"];
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(k)),
    sizes.length - 1,
  );
  return `${(bytes / k ** i).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

function formatRate(bytesPerSec) {
  if (!bytesPerSec || bytesPerSec <= 0.5) return "0 B/s";
  return `${formatBytes(bytesPerSec)}/s`;
}

function lastVal(arr) {
  return arr.length ? arr[arr.length - 1] : 0;
}
function minVal(arr) {
  return arr.length ? Math.min(...arr) : 0;
}
function maxVal(arr) {
  return arr.length ? Math.max(...arr) : 0;
}
function avgVal(arr) {
  if (!arr.length) return 0;
  return arr.reduce((sum, v) => sum + v, 0) / arr.length;
}
function deltaRate(arr) {
  if (arr.length < 2) return 0;
  const diff = arr[arr.length - 1] - arr[arr.length - 2];
  return diff > 0 ? diff / pollSeconds.value : 0;
}

const currentCpu = computed(() => lastVal(history.value.cpu));
const currentMemPerc = computed(() => lastVal(history.value.memPerc));
const currentMemUsed = computed(() => lastVal(history.value.memUsed));

const netRxRate = computed(() => deltaRate(history.value.netIn));
const netTxRate = computed(() => deltaRate(history.value.netOut));
const blkReadRate = computed(() => deltaRate(history.value.blockRead));
const blkWriteRate = computed(() => deltaRate(history.value.blockWrite));

const cpuPressureLabel = computed(() => {
  if (currentCpu.value >= 85) return "High";
  if (currentCpu.value >= 50) return "Active";
  return "Normal";
});

const memPressureLabel = computed(() => {
  if (currentMemPerc.value >= 85) return "High";
  if (currentMemPerc.value >= 60) return "Elevated";
  return "Normal";
});

async function fetchStats() {
  if (!identifier.value) return;
  try {
    const res = await apiFetch(
      `${apiBase.value}/api/container/${identifier.value}/stats`,
    );
    const data = await res.json();
    if (!data.success) throw new Error(data.error || "Stats unavailable");
    statsError.value = "";
    const s = data.stats;
    latestStats.value = s;

    push("cpu", parsePerc(s.cpu));
    push("memPerc", parsePerc(s.memPerc));
    const [memUsed, limit] = parseMemUsage(s.mem);
    if (limit > 0) memLimit.value = limit;
    push("memUsed", memUsed);
    const [netIn, netOut] = parseIoPair(s.netIO);
    push("netIn", netIn);
    push("netOut", netOut);
    const [blkR, blkW] = parseIoPair(s.blockIO);
    push("blockRead", blkR);
    push("blockWrite", blkW);
    push("pids", parseFloat(s.pids) || 0);
  } catch (err) {
    statsError.value = `Stats unavailable: ${err.message}`;
  }
}

const statusClass = computed(() => {
  if (!agent.value) return "status-unknown";
  if (agent.value.pending) return "status-pending";
  return "status-running";
});

const statusLabel = computed(() => {
  if (!agent.value) return "unknown";
  if (agent.value.pending) return "booting";
  return "running";
});

let statsInterval = null;

function restartPolling() {
  clearInterval(statsInterval);
  if (!isPaused.value) {
    statsInterval = setInterval(fetchStats, pollSeconds.value * 1000);
  }
}

function setPollInterval(sec) {
  pollSeconds.value = sec;
  restartPolling();
}

function togglePause() {
  isPaused.value = !isPaused.value;
  if (!isPaused.value) fetchStats();
  restartPolling();
}

// --- Live Container Logs ---
const MAX_LOG_LINES = 500;
const logLines = ref([]);
const logEl = ref(null);
const logFilter = ref("all");
const logSearch = ref("");
const autoScroll = ref(true);
const logsExpanded = ref(false);
const copiedLogs = ref(false);
let logEventSource = null;

const stderrCount = computed(
  () => logLines.value.filter((l) => l.stream === "stderr").length,
);

const filteredLogs = computed(() => {
  const q = logSearch.value.trim().toLowerCase();
  return logLines.value.filter((entry) => {
    if (logFilter.value !== "all" && entry.stream !== logFilter.value)
      return false;
    if (q && !entry.text.toLowerCase().includes(q)) return false;
    return true;
  });
});

function scrollLogsToBottom() {
  if (!autoScroll.value || !logEl.value) return;
  nextTick(() => {
    if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight;
  });
}

function toggleAutoScroll() {
  autoScroll.value = !autoScroll.value;
  if (autoScroll.value) scrollLogsToBottom();
}

function onLogScroll() {
  if (!logEl.value) return;
  const { scrollTop, scrollHeight, clientHeight } = logEl.value;
  const nearBottom = scrollHeight - scrollTop - clientHeight < 28;
  if (!nearBottom && autoScroll.value) {
    autoScroll.value = false;
  }
}

async function copyLogs() {
  const text = filteredLogs.value
    .map(
      (l) =>
        `${l.ts ? l.ts + " " : ""}[${l.stream === "stderr" ? "ERR" : "OUT"}] ${l.text}`,
    )
    .join("\n");
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    /* ignore */
  }
  copiedLogs.value = true;
  setTimeout(() => {
    copiedLogs.value = false;
  }, 1500);
}

function parseLogLine(raw) {
  const tsMatch = raw.match(/^(\S+)\s+(.*)/);
  if (tsMatch) {
    const ts = new Date(tsMatch[1]);
    const time = isNaN(ts) ? "" : ts.toLocaleTimeString();
    return { ts: time || tsMatch[1].slice(0, 19), text: tsMatch[2] };
  }
  return { ts: "", text: raw };
}

function startLogStream() {
  if (!identifier.value) return;
  if (logEventSource) {
    logEventSource.close();
    logEventSource = null;
  }

  const token = getBrowserSessionToken();
  const tokenParam = token ? `&token=${encodeURIComponent(token)}` : "";
  const url = `${apiBase.value}/api/container/${encodeURIComponent(identifier.value)}/logs/stream?tail=80${tokenParam}`;
  logEventSource = new EventSource(url);

  logEventSource.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data);
      if (msg.type === "end" || msg.type === "error") return;
      const { ts, text } = parseLogLine(msg.line);
      logLines.value.push({ ts, text, stream: msg.stream });
      if (logLines.value.length > MAX_LOG_LINES)
        logLines.value.splice(0, logLines.value.length - MAX_LOG_LINES);
      scrollLogsToBottom();
    } catch {}
  };
}

// --- Lifecycle ---
onMounted(() => {
  fetchStats();
  restartPolling();
  startLogStream();
});

onBeforeUnmount(() => {
  clearInterval(statsInterval);
  logEventSource?.close();
});

watch(identifier, (val, old) => {
  if (val && val !== old) {
    logLines.value = [];
    startLogStream();
  }
});
</script>

<style src="../assets/css/ComputerUsageView.css" scoped></style>
