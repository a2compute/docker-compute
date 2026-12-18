<template>
  <div class="analytics-page" v-if="agent">
    <!-- Top Header -->
    <PageHeader
      :back-to="`/computer/${agent.id}`"
      back-title="Back to computer"
      :crumbs="[
        { label: 'Computers', to: '/dashboard' },
        { label: agent.name, to: `/computer/${agent.id}` },
        { label: 'Analytics', icon: Analytics01Icon },
      ]"
      :status="!loading ? 'Last 30 days' : ''"
    >
      <template #actions>
        <button
          type="button"
          class="ui-circle-btn"
          @click="fetchData"
          :disabled="loading"
          title="Refresh analytics"
          aria-label="Refresh analytics"
        >
          <HugeiconsIcon
            :icon="Refresh01Icon"
            :size="14"
            :class="{ spinning: loading }"
          />
        </button>

        <button
          type="button"
          class="ui-pill-btn"
          @click="router.push(`/computer/${props.id}/history`)"
          title="View activity history"
        >
          <HugeiconsIcon :icon="Clock01Icon" :size="13" />
          <span>History</span>
        </button>

        <button
          type="button"
          class="ui-pill-btn"
          @click="showGraph = true"
          :disabled="allRecords.length === 0"
          title="Open command flow graph"
        >
          <HugeiconsIcon :icon="HierarchyIcon" :size="13" />
          <span>Word Graph</span>
        </button>
      </template>
    </PageHeader>

    <!-- Body Shell: Left Sidebar + Full-Width Analytics Console -->
    <div class="ana-shell">
      <FleetSidebar
        v-model:collapsed="isSidebarCollapsed"
        @new-computer="showNewComputerModal = true"
        @open-ws-settings="openWsSettings()"
        @open-ws-settings-tab="openWsSettingsTab"
      />

      <main class="ana-main">
        <div class="ana-canvas-grid" aria-hidden="true" />

        <div class="ana-container">
          <!-- Context Strip -->
          <div class="ana-context-bar" v-if="!loading">
            <div class="ana-context-left">
              <span class="ana-context-item">
                Computer <strong>{{ agent.name }}</strong>
              </span>
              <span class="ana-context-sep" aria-hidden="true">·</span>
              <span class="ana-context-item">
                Type <strong>{{ agent.type || "desktop" }}</strong>
              </span>
              <span class="ana-context-sep" aria-hidden="true">·</span>
              <span class="ana-context-item">
                Events <strong>{{ formatCount(summary.total) }}</strong>
              </span>
            </div>
            <div class="ana-context-right">
              <span class="ana-window-pill">Rolling 30-day window</span>
            </div>
          </div>

          <!-- Loading -->
          <div v-if="loading" class="ana-state-card">
            <div class="ana-spinner"><span /><span /><span /></div>
            <span>Loading analytics…</span>
          </div>

          <!-- Empty -->
          <div v-else-if="allRecords.length === 0" class="ana-state-card">
            <div class="ana-empty-ico">
              <HugeiconsIcon :icon="Analytics01Icon" :size="20" />
            </div>
            <p class="ana-empty-title">No activity data recorded yet</p>
            <p class="ana-empty-desc">
              Run shell commands, scripts, or agent sessions on this computer to populate usage metrics.
            </p>
            <button type="button" class="ui-pill-btn sm" @click="fetchData">
              <HugeiconsIcon :icon="Refresh01Icon" :size="12" />
              <span>Refresh</span>
            </button>
          </div>

          <!-- Dashboard Bento Grid -->
          <div v-else class="ana-body">
            <!-- Row 1: 4 KPI Cards -->
            <section class="ana-grid-kpi" aria-label="Key metrics">
              <AnalyticsKpiCard
                label="Activities · 30d"
                :value="formatCount(summary.total)"
                :delta="activityDelta"
                :bars="miniBarBuckets"
              />

              <AnalyticsKpiCard
                label="Unique Agents"
                :value="formatCount(summary.uniqueAgents.length)"
                :delta="agentsStatusDelta"
                subtext="distinct agents · all channels"
              />

              <AnalyticsKpiCard
                label="Avg Daily Activities"
                :value="summary.avgPerActiveDay"
                :delta="successTrendDelta"
                subtext="Activities ÷ Active Days"
              />

              <AnalyticsKpiCard
                label="Failure Rate"
                :value="`${summary.failureRate}%`"
                :badge="failureWatchBadge"
                :delta="failureDelta"
                subtext="exit_code ≠ 0 · failed runs"
              />
            </section>

            <!-- Row 2: 4 Breakdown Cards -->
            <section class="ana-grid-bottom" aria-label="Activity breakdowns">
              <AnalyticsSegmentedBarCard
                title="Agent Share"
                :segments="agentSegments"
                :footer-prefix="agentShareFooter.prefix"
                :footer-highlight="agentShareFooter.highlight"
                :footer-suffix="agentShareFooter.suffix"
              />

              <AnalyticsVerticalBarCard
                title="Activity Mix"
                :items="typeMixBars"
                :footer-prefix="typeMixFooter.prefix"
                :footer-highlight="typeMixFooter.highlight"
                :footer-suffix="typeMixFooter.suffix"
              />

              <AnalyticsCard title="Agent Load" subtitle="activities per agent">
                <div class="ana-load-body">
                  <div class="ana-load-val">{{ summary.avgPerAgent }}</div>
                  <div class="ana-load-delta">
                    <span class="ana-load-dot" />
                    {{ summary.uniqueAgents.length }} active agent{{ summary.uniqueAgents.length === 1 ? "" : "s" }}
                  </div>
                </div>
                <template #footer>
                  <span>Top agent: </span>
                  <strong class="ana-text-strong">{{ summary.topAgent?.key || "—" }}</strong>
                  <span v-if="summary.topAgent">
                    · {{ summary.topAgent.sharePct }}% of activity
                  </span>
                </template>
              </AnalyticsCard>

              <AnalyticsDonutCard
                title="Exit Rate"
                subtitle="Success Breakdown"
                :percentage="summary.successRate"
                metric-label="successful exits (code 0)"
                ring-color="#d4d4d8"
                :footer-items="exitDonutFooter"
              />
            </section>

            <!-- Row 3: Activity Over Time + Command Word Cloud -->
            <section v-if="byDay.length > 0 || cloudWords.length > 0" class="ana-grid-deep">
              <AnalyticsCard
                v-if="byDay.length > 0"
                title="Activity Over Time"
                :subtitle="`last ${byDay.length} days`"
              >
                <div class="timechart-wrap">
                  <canvas ref="timeCanvas" />
                </div>
              </AnalyticsCard>

              <AnalyticsCard
                v-if="cloudWords.length > 0"
                title="Command Analysis"
                :subtitle="`${cloudWords.length} tokens`"
              >
                <div class="word-cloud-wrap" ref="cloudWrap">
                  <canvas ref="cloudCanvas" class="word-cloud-canvas" />
                </div>
              </AnalyticsCard>
            </section>
          </div>
        </div>
      </main>
    </div>

    <!-- Sidebar Modals -->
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

  <div v-else class="ana-not-found">
    <p>Computer not found.</p>
    <button type="button" class="ui-pill-btn" @click="router.back()">Go back</button>
  </div>

  <!-- Word Graph fullscreen modal -->
  <Teleport to="body">
    <Transition name="mg-modal-fade">
      <div v-if="showGraph" class="mg-overlay" @click.self="showGraph = false">
        <div class="mg-modal" role="dialog" aria-modal="true" aria-label="Command Flow Graph">
          <div class="mg-modal-header">
            <div class="mg-modal-title-row">
              <div class="mg-modal-ico">
                <HugeiconsIcon :icon="HierarchyIcon" :size="15" />
              </div>
              <div class="mg-modal-copy">
                <span class="mg-modal-title">Command Flow Graph</span>
                <span class="mg-modal-sub">
                  {{ agent?.name }} · agents → commands → words
                </span>
              </div>
            </div>
            <button
              type="button"
              class="ui-circle-btn sm"
              @click="showGraph = false"
              title="Close"
              aria-label="Close"
            >
              <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
            </button>
          </div>
          <div class="mg-modal-body">
            <MemoryGraph :records="allRecords" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from "vue";
import { useRouter } from "vue-router";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useSidebarStore } from "../stores/useSidebarStore.js";
import { apiFetch } from "../helpers/fleetApi.js";
import {
  resolveApiBase,
  AnalyticsAggregator,
  formatCount,
  formatDeltaBadge,
  pickPaletteColor,
} from "../helpers/utils.js";
import PageHeader from "../components/PageHeader.vue";
import FleetSidebar from "../components/FleetSidebar.vue";
import NewComputerModal from "../components/NewComputerModal.vue";
import WorkspaceSettingsModal from "../components/WorkspaceSettingsModal.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Analytics01Icon,
  Cancel01Icon,
  Clock01Icon,
  HierarchyIcon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons";
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Filler,
  Tooltip,
} from "chart.js";
import WordCloud from "wordcloud";
import MemoryGraph from "../components/MemoryGraph.vue";
import AnalyticsCard from "../components/AnalyticsCard.vue";
import AnalyticsKpiCard from "../components/AnalyticsKpiCard.vue";
import AnalyticsSegmentedBarCard from "../components/AnalyticsSegmentedBarCard.vue";
import AnalyticsVerticalBarCard from "../components/AnalyticsVerticalBarCard.vue";
import AnalyticsDonutCard from "../components/AnalyticsDonutCard.vue";

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Filler,
  Tooltip,
);

const MATURE_GRAY_PALETTE = ["#d4d4d8", "#a1a1aa", "#71717a", "#52525b"];
const MATURE_CLOUD_PALETTE = ["#dedede", "#b4b4bc", "#9e9e9e", "#828282", "#6e6e78"];

const props = defineProps({ id: String });
const router = useRouter();
const containerStore = useContainerStore();
const authStore = useAuthStore();
const toastStore = useToastStore();

const agent = computed(() => containerStore.getContainer(props.id));
const allRecords = ref([]);
const loading = ref(false);
const showGraph = ref(false);

// --- Sidebar & Shared Modals ---
const { isCollapsed: isSidebarCollapsed } = useSidebarStore();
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

const timeCanvas = ref(null);
const cloudCanvas = ref(null);
const cloudWrap = ref(null);
let chartInstance = null;
let cloudResizeTimer = null;

// --- Reusable analytics aggregator ---
const analytics = computed(() => new AnalyticsAggregator(allRecords.value));
const summary = computed(() => analytics.value.getSummary());
const miniBarBuckets = computed(() => analytics.value.getMiniBarBuckets(12));

const agentSegments = computed(() =>
  analytics.value.getSegmentedShare("agent", {
    maxSegments: 4,
    palette: MATURE_GRAY_PALETTE,
  }),
);

const typeMixBars = computed(() => {
  const segments = analytics.value.getSegmentedShare("activity_type", {
    maxSegments: 4,
  });
  return segments.map((seg, idx) => ({
    ...seg,
    color: MATURE_GRAY_PALETTE[idx % MATURE_GRAY_PALETTE.length],
  }));
});

const byDay = computed(() => analytics.value.getDailySeries(30, true));
const cloudTokensResult = computed(() => analytics.value.getTopTokens({ limit: 80 }));
const cloudWords = computed(() => cloudTokensResult.value.tokens);

// --- KPI badges & deltas ---
const activityDelta = computed(() => {
  const realDelta = formatDeltaBadge(summary.value.periodDeltaPct);
  if (realDelta) return realDelta;
  return {
    text: `${summary.value.recentSharePct}% in recent 15d`,
    tone: "neutral",
  };
});

const agentsStatusDelta = computed(() => ({
  text: `${summary.value.activeDays} active day${summary.value.activeDays === 1 ? "" : "s"}`,
  tone: "neutral",
}));

const successTrendDelta = computed(() => ({
  text: `▲ ${summary.value.successRate}% success`,
  tone: summary.value.successRate >= 85 ? "positive" : "neutral",
}));

const failureWatchBadge = computed(() => {
  const rate = summary.value.failureRate;
  if (rate >= 10) return { text: "Watch", tone: "danger" };
  if (rate > 0) return { text: "Monitor", tone: "warning" };
  return { text: "Healthy", tone: "success" };
});

const failureDelta = computed(() => {
  const realPp = formatDeltaBadge(summary.value.failureDeltaPp, {
    suffix: "pp",
    invertTone: true,
  });
  if (realPp) return realPp;
  return {
    text: `${formatCount(summary.value.failureCount)} failed`,
    tone: summary.value.failureCount > 0 ? "negative" : "positive",
  };
});

// --- Bottom row view models ---
const agentShareFooter = computed(() => {
  const top = agentSegments.value[0];
  if (!top) return { prefix: "", highlight: "", suffix: "" };
  return {
    prefix: `${top.label} drives `,
    highlight: `${top.pct}%`,
    suffix: " of logged events",
  };
});

const typeMixFooter = computed(() => {
  const top = typeMixBars.value[0];
  const second = typeMixBars.value[1];
  if (!top) return { prefix: "", highlight: "", suffix: "" };
  return {
    prefix: `${top.label} leads at `,
    highlight: `${top.pct}%`,
    suffix: second ? ` vs ${second.label} (${second.pct}%)` : "",
  };
});

const exitDonutFooter = computed(() => [
  { text: "Failure rate · " },
  { text: `${summary.value.failureRate}%`, tone: "warning" },
  { text: " · non-zero exits · " },
  { text: `${formatCount(summary.value.failureCount)} errors`, tone: "danger" },
]);

// --- Chart.js — time chart ---
function renderTimeChart() {
  if (!timeCanvas.value || !byDay.value.length) return;
  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }

  const ctx = timeCanvas.value.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 0, 190);
  gradient.addColorStop(0, "rgba(212, 212, 216, 0.22)");
  gradient.addColorStop(0.7, "rgba(212, 212, 216, 0.05)");
  gradient.addColorStop(1, "rgba(212, 212, 216, 0)");

  const labels = byDay.value.map((d) => d.shortDate || "");
  const data = byDay.value.map((d) => d.count);
  const dates = byDay.value.map((d) => d.date);

  chartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          data,
          borderColor: "#d4d4d8",
          backgroundColor: gradient,
          borderWidth: 1.75,
          fill: true,
          tension: 0.38,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointHoverBackgroundColor: "#dedede",
          pointHoverBorderColor: "#111113",
          pointHoverBorderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 600, easing: "easeOutQuart" },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#141417",
          borderColor: "rgba(255, 255, 255, 0.12)",
          borderWidth: 1,
          titleColor: "#9e9e9e",
          titleFont: { size: 11 },
          bodyColor: "#dedede",
          bodyFont: { size: 13, weight: "600" },
          padding: 10,
          callbacks: {
            title: (items) => dates[items[0].dataIndex] ?? "",
            label: (item) =>
              ` ${item.raw} activit${item.raw === 1 ? "y" : "ies"}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { color: "#71717a", font: { size: 10 }, maxRotation: 0 },
        },
        y: {
          grid: { color: "rgba(255, 255, 255, 0.06)" },
          border: { display: false, dash: [3, 3] },
          ticks: {
            color: "#71717a",
            font: { size: 10 },
            maxTicksLimit: 4,
            padding: 8,
          },
          min: 0,
        },
      },
      interaction: { mode: "index", intersect: false },
    },
  });
}

// --- wordcloud2 ---
function renderWordCloud() {
  if (!cloudCanvas.value || !cloudWrap.value || !cloudWords.value.length) return;
  const W = cloudWrap.value.clientWidth || 400;
  const H = 200;
  cloudCanvas.value.width = W;
  cloudCanvas.value.height = H;
  const maxC = Math.max(1, cloudWords.value[0]?.count ?? 1);

  WordCloud(cloudCanvas.value, {
    list: cloudWords.value.map((w) => [w.word, w.count]),
    gridSize: Math.max(6, Math.round((10 * W) / 700)),
    weightFactor(size) {
      const ratio = size / maxC;
      return Math.max(10, Math.round(10 + 36 * Math.pow(ratio, 0.52)));
    },
    fontFamily:
      '"GeistSans", "GeistSans Fallback", -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif',
    fontWeight: "600",
    color(word) {
      return pickPaletteColor(word, MATURE_CLOUD_PALETTE);
    },
    rotateRatio: 0.25,
    rotationSteps: 2,
    backgroundColor: "transparent",
    drawOutOfBound: false,
    shrinkToFit: true,
    minSize: 10,
  });
}

function scheduleCloudRedraw() {
  if (cloudResizeTimer) clearTimeout(cloudResizeTimer);
  cloudResizeTimer = setTimeout(() => {
    nextTick(renderWordCloud);
  }, 240);
}

function onWindowKeydown(e) {
  if (e.key === "Escape" && showGraph.value) {
    showGraph.value = false;
  }
}

// --- Watch + mount ---
watch(byDay, () => nextTick(renderTimeChart), { deep: true });
watch(cloudWords, () => nextTick(renderWordCloud), { deep: true });
watch(isSidebarCollapsed, scheduleCloudRedraw);

onUnmounted(() => {
  window.removeEventListener("keydown", onWindowKeydown);
  window.removeEventListener("resize", scheduleCloudRedraw);
  if (cloudResizeTimer) clearTimeout(cloudResizeTimer);
  if (chartInstance) chartInstance.destroy();
});

async function fetchData() {
  if (!agent.value) return;
  loading.value = true;
  try {
    const base = resolveApiBase(agent.value.hostname);
    const res = await apiFetch(
      `${base}/api/container/${agent.value.name}/history?tail=5000`,
    );
    const data = await res.json();
    if (data.success) allRecords.value = data.history || [];
  } catch {
    // keep empty
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeydown);
  window.addEventListener("resize", scheduleCloudRedraw);
  fetchData();
});
</script>

<style src="../assets/css/ComputerAnalyticsView.css" scoped></style>

<style>
/* Modal transition — unscoped so Teleport target receives it */
.mg-modal-fade-enter-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}
.mg-modal-fade-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}
.mg-modal-fade-enter-from,
.mg-modal-fade-leave-to {
  opacity: 0;
  transform: scale(0.97);
}
</style>
