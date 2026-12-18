<template>
  <div class="history-page" v-if="agent">
    <!-- Top Header -->
    <PageHeader
      :back-to="`/computer/${agent.id}`"
      back-title="Back to computer"
      :crumbs="[
        { label: 'Computers', to: '/dashboard' },
        { label: agent.name, to: `/computer/${agent.id}` },
        { label: 'History', icon: Clock01Icon },
      ]"
      :count="!loading ? filtered.length : null"
    >
      <template #actions>
        <button
          type="button"
          class="ui-circle-btn"
          @click="fetchHistory"
          :disabled="loading"
          title="Refresh history"
          aria-label="Refresh history"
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
          @click="router.push(`/computer/${props.id}/analytics`)"
          title="Open analytics"
        >
          <HugeiconsIcon :icon="Analytics01Icon" :size="13" />
          <span>Analytics</span>
        </button>
      </template>
    </PageHeader>

    <!-- Body Shell: Left Sidebar + Full-Width History Console -->
    <div class="hist-shell">
      <FleetSidebar
        v-model:collapsed="isSidebarCollapsed"
        @new-computer="showNewComputerModal = true"
        @open-ws-settings="openWsSettings()"
        @open-ws-settings-tab="openWsSettingsTab"
      />

      <main class="hist-main">
        <div class="hist-canvas-grid" aria-hidden="true" />

        <div class="hist-container">
          <!-- Telemetry Strip -->
          <section class="hist-stats-strip" aria-label="History summary">
            <div class="hist-stat-card">
              <div class="hist-stat-ico tone-1">
                <HugeiconsIcon :icon="Activity01Icon" :size="15" />
              </div>
              <div class="hist-stat-copy">
                <span class="hist-stat-val">{{ filtered.length.toLocaleString() }}</span>
                <span class="hist-stat-label">
                  Logged Events
                  <span v-if="hasActiveFilters && allRecords.length !== filtered.length" class="hist-stat-sub">
                    · of {{ allRecords.length.toLocaleString() }}
                  </span>
                </span>
              </div>
            </div>

            <div class="hist-stat-card">
              <div class="hist-stat-ico tone-2">
                <HugeiconsIcon :icon="CheckmarkCircle01Icon" :size="15" />
              </div>
              <div class="hist-stat-copy">
                <span class="hist-stat-val">{{ successCount.toLocaleString() }}</span>
                <span class="hist-stat-label">
                  Successful Runs
                  <span v-if="filtered.length" class="hist-stat-sub">· {{ successRate }}%</span>
                </span>
              </div>
            </div>

            <div class="hist-stat-card">
              <div class="hist-stat-ico tone-3">
                <HugeiconsIcon :icon="AlertCircleIcon" :size="15" />
              </div>
              <div class="hist-stat-copy">
                <span class="hist-stat-val">{{ failureCount.toLocaleString() }}</span>
                <span class="hist-stat-label">Non-Zero Exits</span>
              </div>
            </div>

            <div class="hist-stat-card">
              <div class="hist-stat-ico tone-4">
                <HugeiconsIcon :icon="UserGroupIcon" :size="15" />
              </div>
              <div class="hist-stat-copy">
                <span class="hist-stat-val">{{ uniqueAgentCount.toLocaleString() }}</span>
                <span class="hist-stat-label">Active Agents</span>
              </div>
            </div>
          </section>

          <!-- Unified Activity Log Panel -->
          <section class="hist-panel" aria-label="Activity log">
            <!-- Filter Toolbar -->
            <div class="hist-toolbar">
              <div class="hist-search-wrap">
                <HugeiconsIcon :icon="Search01Icon" :size="14" class="hist-search-ico" />
                <input
                  v-model="filterSearch"
                  class="hist-search-input"
                  placeholder="Search commands or output…"
                  aria-label="Search commands or output"
                  @input="currentPage = 1"
                />
                <button
                  v-if="filterSearch"
                  type="button"
                  class="hist-search-clear"
                  @click="filterSearch = ''"
                  title="Clear search"
                  aria-label="Clear search"
                >
                  <HugeiconsIcon :icon="Cancel01Icon" :size="12" />
                </button>
              </div>

              <div class="hist-filter-controls">
                <div class="hf-field">
                  <label class="hf-label" for="hf-type">Type</label>
                  <select
                    id="hf-type"
                    v-model="filterType"
                    class="hf-select"
                    @change="currentPage = 1"
                  >
                    <option value="">All types</option>
                    <option v-for="t in ACTIVITY_TYPES" :key="t" :value="t">{{ t }}</option>
                  </select>
                </div>

                <div class="hf-field">
                  <label class="hf-label" for="hf-agent">Agent</label>
                  <input
                    id="hf-agent"
                    v-model="filterAgent"
                    class="hf-input hf-agent"
                    placeholder="IP or name…"
                    @input="currentPage = 1"
                  />
                </div>

                <div class="hf-field">
                  <label class="hf-label" for="hf-from">From</label>
                  <input
                    id="hf-from"
                    v-model="filterDateFrom"
                    class="hf-input hf-date"
                    type="date"
                    @change="currentPage = 1"
                  />
                </div>

                <div class="hf-field">
                  <label class="hf-label" for="hf-to">To</label>
                  <input
                    id="hf-to"
                    v-model="filterDateTo"
                    class="hf-input hf-date"
                    type="date"
                    @change="currentPage = 1"
                  />
                </div>

                <button
                  v-if="hasActiveFilters"
                  type="button"
                  class="ui-pill-btn sm ghost hist-clear-btn"
                  @click="clearFilters"
                  title="Clear all filters"
                >
                  <HugeiconsIcon :icon="Cancel01Icon" :size="12" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <!-- Table Region -->
            <div class="hist-table-wrap">
              <!-- Loading -->
              <div v-if="loading" class="hist-state">
                <div class="hist-spinner"><span /><span /><span /></div>
                <span>Loading activity history…</span>
              </div>

              <!-- Error -->
              <div v-else-if="error" class="hist-state hist-state--error">
                <div class="hist-state-ico">
                  <HugeiconsIcon :icon="AlertCircleIcon" :size="18" />
                </div>
                <p class="hist-state-title">Unable to load history</p>
                <p class="hist-state-desc">{{ error }}</p>
                <button type="button" class="ui-pill-btn sm" @click="fetchHistory">
                  <HugeiconsIcon :icon="Refresh01Icon" :size="12" />
                  <span>Retry</span>
                </button>
              </div>

              <!-- Empty -->
              <div v-else-if="filtered.length === 0" class="hist-state">
                <div class="hist-state-ico">
                  <HugeiconsIcon :icon="Clock01Icon" :size="18" />
                </div>
                <p class="hist-state-title">
                  {{ allRecords.length === 0 ? "No activity recorded yet" : "No matching records" }}
                </p>
                <p class="hist-state-desc">
                  {{
                    allRecords.length === 0
                      ? "Commands, shell runs, and GUI actions on this computer will appear here."
                      : "Try adjusting or clearing your active search and date filters."
                  }}
                </p>
                <button
                  v-if="hasActiveFilters"
                  type="button"
                  class="ui-pill-btn sm"
                  @click="clearFilters"
                >
                  Clear filters
                </button>
              </div>

              <!-- Table -->
              <table v-else class="history-table">
                <thead>
                  <tr>
                    <th class="col-num">#</th>
                    <th class="col-time">Timestamp</th>
                    <th class="col-type">Type</th>
                    <th class="col-agent">Agent</th>
                    <th class="col-command">Command</th>
                    <th class="col-output">Output</th>
                    <th class="col-exit">Exit</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(row, idx) in paginatedRecords"
                    :key="row.id ?? `${row.timestamp}-${idx}`"
                    :class="{
                      'row-error': row.exit_code !== 0 && row.exit_code !== null && row.exit_code !== undefined,
                      'row-clickable': true,
                    }"
                    @click="openDetail(row)"
                  >
                    <td class="col-num">{{ (currentPage - 1) * rowsPerPage + idx + 1 }}</td>
                    <td class="col-time">{{ formatTs(row.timestamp) }}</td>
                    <td class="col-type">
                      <span class="type-badge" :class="`type-${row.activity_type}`">
                        {{ row.activity_type }}
                      </span>
                    </td>
                    <td class="col-agent" :title="row.agent || ''">{{ row.agent || "—" }}</td>
                    <td class="col-command">
                      <span class="cell-code">{{ row.command || "—" }}</span>
                    </td>
                    <td class="col-output">
                      <span class="cell-code cell-output">{{ row.output || "—" }}</span>
                    </td>
                    <td class="col-exit">
                      <span class="exit-badge" :class="exitClass(row.exit_code)">
                        {{ row.exit_code ?? "—" }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Integrated Pagination Footer -->
            <div class="hist-pagination" v-if="!loading && filtered.length > 0">
              <div class="pagination-left">
                <span class="pagination-info">
                  Showing <strong>{{ rangeStart }}–{{ rangeEnd }}</strong> of
                  <strong>{{ filtered.length.toLocaleString() }}</strong>
                </span>
                <div class="rpp-group">
                  <label class="rpp-label" for="hist-rpp">Rows</label>
                  <select
                    id="hist-rpp"
                    v-model="rowsPerPage"
                    class="rpp-select"
                    @change="currentPage = 1"
                  >
                    <option :value="10">10</option>
                    <option :value="20">20</option>
                    <option :value="50">50</option>
                    <option :value="100">100</option>
                  </select>
                </div>
              </div>

              <div class="pagination-pages">
                <button
                  type="button"
                  class="page-btn"
                  :disabled="currentPage === 1"
                  @click="currentPage = 1"
                  title="First page"
                >«</button>
                <button
                  type="button"
                  class="page-btn"
                  :disabled="currentPage === 1"
                  @click="currentPage--"
                  title="Previous page"
                >‹</button>

                <template v-for="(p, i) in visiblePages" :key="`${p}-${i}`">
                  <span v-if="p === '...'" class="page-ellipsis">…</span>
                  <button
                    v-else
                    type="button"
                    class="page-btn"
                    :class="{ active: p === currentPage }"
                    @click="currentPage = p"
                  >{{ p }}</button>
                </template>

                <button
                  type="button"
                  class="page-btn"
                  :disabled="currentPage === totalPages"
                  @click="currentPage++"
                  title="Next page"
                >›</button>
                <button
                  type="button"
                  class="page-btn"
                  :disabled="currentPage === totalPages"
                  @click="currentPage = totalPages"
                  title="Last page"
                >»</button>
              </div>
            </div>
          </section>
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

    <!-- Activity Detail Modal -->
    <Teleport to="body">
      <Transition name="detail-fade">
        <div v-if="detailRow" class="detail-backdrop" @click.self="detailRow = null">
          <div class="detail-modal" role="dialog" aria-modal="true" aria-label="Activity details">
            <!-- Header -->
            <div class="detail-header">
              <div class="detail-header-left">
                <div class="detail-ico">
                  <HugeiconsIcon :icon="TerminalIcon" :size="15" />
                </div>
                <div class="detail-head-copy">
                  <div class="detail-head-top">
                    <span class="type-badge" :class="`type-${detailRow.activity_type}`">
                      {{ detailRow.activity_type }}
                    </span>
                    <span class="detail-agent">{{ detailRow.agent || "unknown agent" }}</span>
                  </div>
                  <span class="detail-ts">{{ formatTs(detailRow.timestamp) }}</span>
                </div>
              </div>

              <div class="detail-header-right">
                <span class="exit-badge" :class="exitClass(detailRow.exit_code)">
                  exit {{ detailRow.exit_code ?? "—" }}
                </span>
                <button
                  type="button"
                  class="ui-circle-btn sm"
                  @click="detailRow = null"
                  title="Close"
                  aria-label="Close"
                >
                  <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
                </button>
              </div>
            </div>

            <!-- Command -->
            <div class="detail-section">
              <div class="detail-section-head">
                <span class="detail-section-label">Command</span>
                <button
                  v-if="detailRow.command"
                  type="button"
                  class="ui-pill-btn xs ghost"
                  @click="copyBlock('cmd', detailRow.command)"
                >
                  <HugeiconsIcon
                    :icon="copiedKey === 'cmd' ? Tick01Icon : Copy01Icon"
                    :size="11"
                  />
                  <span>{{ copiedKey === "cmd" ? "Copied" : "Copy" }}</span>
                </button>
              </div>
              <pre class="detail-code">{{ detailRow.command || "(empty)" }}</pre>
            </div>

            <!-- Output -->
            <div class="detail-section">
              <div class="detail-section-head">
                <span class="detail-section-label">Output</span>
                <button
                  v-if="detailRow.output"
                  type="button"
                  class="ui-pill-btn xs ghost"
                  @click="copyBlock('out', detailRow.output)"
                >
                  <HugeiconsIcon
                    :icon="copiedKey === 'out' ? Tick01Icon : Copy01Icon"
                    :size="11"
                  />
                  <span>{{ copiedKey === "out" ? "Copied" : "Copy" }}</span>
                </button>
              </div>
              <pre
                class="detail-code detail-output"
                :class="{
                  'detail-output-err':
                    detailRow.exit_code !== 0 &&
                    detailRow.exit_code !== null &&
                    detailRow.exit_code !== undefined,
                }"
              >{{ detailRow.output || "(no output)" }}</pre>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>

  <!-- Container not found -->
  <div v-else class="history-not-found">
    <p>Computer not found.</p>
    <button type="button" class="ui-pill-btn" @click="router.back()">Go back</button>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";
import { useRouter } from "vue-router";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useSidebarStore } from "../stores/useSidebarStore.js";
import { apiFetch } from "../helpers/fleetApi.js";
import { resolveApiBase } from "../helpers/utils.js";
import PageHeader from "../components/PageHeader.vue";
import FleetSidebar from "../components/FleetSidebar.vue";
import NewComputerModal from "../components/NewComputerModal.vue";
import WorkspaceSettingsModal from "../components/WorkspaceSettingsModal.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Activity01Icon,
  AlertCircleIcon,
  Analytics01Icon,
  Cancel01Icon,
  CheckmarkCircle01Icon,
  Clock01Icon,
  Copy01Icon,
  Refresh01Icon,
  Search01Icon,
  TerminalIcon,
  Tick01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

const props = defineProps({ id: String });
const router = useRouter();
const containerStore = useContainerStore();
const authStore = useAuthStore();
const toastStore = useToastStore();

const agent = computed(() => containerStore.getContainer(props.id));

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

// --- Data ---
const allRecords = ref([]);
const loading = ref(false);
const error = ref("");

// --- Detail modal ---
const detailRow = ref(null);
const copiedKey = ref("");
let copyTimer = null;

function openDetail(row) {
  detailRow.value = row;
}

async function copyBlock(key, text) {
  try {
    await navigator.clipboard.writeText(text);
    copiedKey.value = key;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copiedKey.value = "";
    }, 1800);
  } catch {
    // clipboard unavailable
  }
}

function onWindowKeydown(e) {
  if (e.key === "Escape" && detailRow.value) {
    detailRow.value = null;
  }
}

const ACTIVITY_TYPES = [
  "bash", "python", "exec", "screenshot",
  "click", "mousedown", "mouseup", "type",
  "key", "scroll", "drag",
];

// --- Filters ---
const filterSearch = ref("");
const filterType = ref("");
const filterAgent = ref("");
const filterDateFrom = ref("");
const filterDateTo = ref("");

const hasActiveFilters = computed(() =>
  Boolean(
    filterSearch.value ||
    filterType.value ||
    filterAgent.value ||
    filterDateFrom.value ||
    filterDateTo.value,
  ),
);

function clearFilters() {
  filterSearch.value = "";
  filterType.value = "";
  filterAgent.value = "";
  filterDateFrom.value = "";
  filterDateTo.value = "";
  currentPage.value = 1;
}

// --- Pagination ---
const rowsPerPage = ref(20);
const currentPage = ref(1);

watch(
  [filterSearch, filterType, filterAgent, filterDateFrom, filterDateTo, rowsPerPage],
  () => { currentPage.value = 1; },
);

// --- Computed ---
const filtered = computed(() => {
  let r = allRecords.value;
  if (filterType.value) {
    r = r.filter((x) => x.activity_type === filterType.value);
  }
  if (filterAgent.value) {
    const q = filterAgent.value.toLowerCase();
    r = r.filter((x) => (x.agent || "").toLowerCase().includes(q));
  }
  if (filterSearch.value) {
    const q = filterSearch.value.toLowerCase();
    r = r.filter(
      (x) =>
        (x.command || "").toLowerCase().includes(q) ||
        (x.output || "").toLowerCase().includes(q),
    );
  }
  if (filterDateFrom.value) {
    r = r.filter((x) => x.timestamp >= filterDateFrom.value);
  }
  if (filterDateTo.value) {
    r = r.filter((x) => x.timestamp <= filterDateTo.value + "T23:59:59");
  }
  return r;
});

const successCount = computed(() =>
  filtered.value.filter((r) => r.exit_code === 0).length,
);

const failureCount = computed(() =>
  filtered.value.filter((r) => r.exit_code !== 0 && r.exit_code !== null && r.exit_code !== undefined).length,
);

const successRate = computed(() => {
  if (!filtered.value.length) return 0;
  return Math.round((successCount.value / filtered.value.length) * 100);
});

const uniqueAgentCount = computed(() => {
  const set = new Set();
  for (const r of filtered.value) {
    if (r.agent) set.add(r.agent);
  }
  return set.size;
});

const totalPages = computed(() =>
  Math.max(1, Math.ceil(filtered.value.length / rowsPerPage.value)),
);

const paginatedRecords = computed(() => {
  const start = (currentPage.value - 1) * rowsPerPage.value;
  return filtered.value.slice(start, start + rowsPerPage.value);
});

const rangeStart = computed(() =>
  filtered.value.length === 0 ? 0 : (currentPage.value - 1) * rowsPerPage.value + 1,
);
const rangeEnd = computed(() =>
  Math.min(currentPage.value * rowsPerPage.value, filtered.value.length),
);

const visiblePages = computed(() => {
  const total = totalPages.value;
  const cur = currentPage.value;
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const pages = [];
  if (cur <= 4) {
    pages.push(1, 2, 3, 4, 5, "...", total);
  } else if (cur >= total - 3) {
    pages.push(1, "...", total - 4, total - 3, total - 2, total - 1, total);
  } else {
    pages.push(1, "...", cur - 1, cur, cur + 1, "...", total);
  }
  return pages;
});

// --- Helpers ---
function formatTs(ts) {
  if (!ts) return "—";
  return ts.replace("T", " ").slice(0, 19);
}

function exitClass(code) {
  if (code === 0) return "exit-ok";
  if (code === null || code === undefined) return "exit-none";
  return "exit-err";
}

// --- Fetch ---
async function fetchHistory() {
  if (!agent.value) return;
  loading.value = true;
  error.value = "";
  try {
    const name = agent.value.name;
    const base = resolveApiBase(agent.value.hostname);
    const res = await apiFetch(`${base}/api/container/${name}/history?tail=5000`);
    const data = await res.json();
    if (data.success) {
      allRecords.value = (data.history || []).slice().reverse();
    } else {
      error.value = data.error || "Failed to load history";
    }
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeydown);
  fetchHistory();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeydown);
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<style src="../assets/css/ComputerHistoryView.css" scoped></style>
