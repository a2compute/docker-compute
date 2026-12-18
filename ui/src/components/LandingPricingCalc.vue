<!--
  Interactive usage & cost estimator ("Priced by the hour or the month").
  Supports platform selection, fleet size slider, interactive drag-to-paint
  24-hour schedule bars with presets, machine size selection, and live estimate.
-->
<template>
  <div class="calc-grid">
    <!-- Left Column: Controls -->
    <div class="calc-controls">
      <!-- Platform -->
      <div class="calc-block">
        <span class="calc-label">Platform</span>
        <div class="calc-platform-row">
          <button
            v-for="p in PLATFORMS"
            :key="p.id"
            type="button"
            class="calc-plat-card"
            :class="{ active: platformId === p.id }"
            @click="selectPlatform(p.id)"
          >
            <span class="calc-plat-name">{{ p.name }}</span>
            <span class="calc-plat-sub">{{ p.unitLabel }}</span>
          </button>
        </div>
      </div>

      <!-- Computers Slider -->
      <div class="calc-block">
        <div class="calc-row-head">
          <span class="calc-label">Computers</span>
          <span class="calc-big-num">{{ computers }}</span>
        </div>
        <input
          v-model.number="computers"
          type="range"
          min="1"
          max="100"
          class="calc-slider"
        />
        <div class="calc-slider-ticks">
          <span>1</span>
          <span>25</span>
          <span>50</span>
          <span>75</span>
          <span>100</span>
        </div>
      </div>

      <!-- Running Each Hour Interactive Chart -->
      <div class="calc-block">
        <div class="calc-row-head">
          <span class="calc-label">Running each hour</span>
          <div class="calc-presets">
            <button
              v-for="preset in PRESETS"
              :key="preset.id"
              type="button"
              class="calc-preset-btn"
              :class="{ active: activePreset === preset.id }"
              @click="applyPreset(preset.id)"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>

        <div class="calc-chart-sub">
          <span>↕ Drag the bars</span>
          <span class="calc-chart-cap">{{ computers }}</span>
        </div>

        <div
          ref="chartRef"
          class="calc-bars"
          @pointerup="stopPainting"
          @pointerleave="stopPainting"
        >
          <div
            v-for="(ratio, idx) in hourRatios"
            :key="idx"
            class="calc-bar-col"
            @pointerdown="startPaintBar($event, idx)"
            @pointermove="movePaintBar($event, idx)"
            :title="`${formatHour(idx)}: ${Math.round(ratio * computers)} computer(s)`"
          >
            <div class="calc-bar-track">
              <div
                class="calc-bar-fill"
                :style="{ height: `${Math.round(ratio * 100)}%` }"
              />
            </div>
          </div>
        </div>

        <div class="calc-axis">
          <span>12 AM</span>
          <span>6 AM</span>
          <span>12 PM</span>
          <span>6 PM</span>
          <span>11 PM</span>
        </div>
      </div>

      <!-- Size / Tier -->
      <div class="calc-block">
        <span class="calc-label">Size</span>
        <div class="calc-tiers">
          <button
            v-for="t in activeTiers"
            :key="t.id"
            type="button"
            class="calc-tier-card"
            :class="{ active: tierId === t.id }"
            @click="tierId = t.id"
          >
            <span class="calc-tier-name">{{ t.name }}</span>
            <span class="calc-tier-price">{{ t.priceLabel }}</span>
            <span class="calc-tier-spec">{{ t.spec }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Right Column: Live Estimate Summary -->
    <aside class="calc-summary">
      <div class="calc-est-block">
        <span class="calc-label">Estimate</span>
        <div class="calc-est-amount">
          <span class="calc-est-val">${{ formattedEstimate }}</span>
          <span class="calc-est-per">a month</span>
        </div>
      </div>

      <div class="calc-breakdown">
        <div class="calc-line">
          <span>Most at once</span>
          <strong>{{ peakCount }}</strong>
        </div>

        <template v-if="currentPlatform.billing === 'hourly'">
          <div class="calc-line">
            <span>Each runs</span>
            <strong>{{ avgHoursPerDay.toFixed(1) }} h/day</strong>
          </div>
          <div class="calc-line">
            <span>By the hour</span>
            <strong>${{ hourlyCost.toLocaleString() }}/mo</strong>
          </div>
          <div class="calc-line">
            <span>All-day cap</span>
            <strong>${{ monthlyCap.toLocaleString() }}</strong>
          </div>
        </template>

        <template v-else>
          <div class="calc-line">
            <span>{{ currentTier.name }} × {{ computers }}</span>
            <strong>${{ estimatedMonthly.toLocaleString() }}</strong>
          </div>
        </template>
      </div>

      <p class="calc-footnote">
        <template v-if="currentPlatform.billing === 'hourly'">
          You pay for the hours each sandbox runs, never idle time. Switch to an
          always-on plan anytime to cap monthly spend.
        </template>
        <template v-else>
          Dedicated nodes are billed monthly for guaranteed hardware isolation,
          whether running 24/7 or on-demand.
        </template>
      </p>

      <button type="button" class="calc-launch-btn" @click="emit('launch')">
        Launch a computer
      </button>
    </aside>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";

const emit = defineEmits(["launch"]);

const PLATFORMS = [
  {
    id: "linux",
    name: "Linux Desktop",
    unitLabel: "per hour",
    billing: "hourly",
    tiers: [
      { id: "med", name: "Medium", priceLabel: "$0.04/hr", hourly: 0.04, cap: 24, spec: "4 vCPU · 8 GB RAM" },
      { id: "lg", name: "Large", priceLabel: "$0.08/hr", hourly: 0.08, cap: 48, spec: "8 vCPU · 16 GB RAM" },
      { id: "xl", name: "XL", priceLabel: "$0.15/hr", hourly: 0.15, cap: 89, spec: "16 vCPU · 32 GB RAM" },
    ],
  },
  {
    id: "terminal",
    name: "Terminal Box",
    unitLabel: "per hour",
    billing: "hourly",
    tiers: [
      { id: "med", name: "Small", priceLabel: "$0.02/hr", hourly: 0.02, cap: 12, spec: "2 vCPU · 4 GB RAM" },
      { id: "lg", name: "Medium", priceLabel: "$0.04/hr", hourly: 0.04, cap: 24, spec: "4 vCPU · 8 GB RAM" },
      { id: "xl", name: "Large", priceLabel: "$0.07/hr", hourly: 0.07, cap: 42, spec: "8 vCPU · 16 GB RAM" },
    ],
  },
  {
    id: "dedicated",
    name: "Dedicated Host",
    unitLabel: "per month",
    billing: "monthly",
    tiers: [
      { id: "med", name: "Dedicated M", priceLabel: "$99/mo", monthly: 99, spec: "8 cores · 16 GB · 256 GB NVMe" },
      { id: "lg", name: "Dedicated Pro", priceLabel: "$189/mo", monthly: 189, spec: "16 cores · 32 GB · 512 GB NVMe" },
    ],
  },
];

const PRESETS = [
  { id: "always", label: "Always on" },
  { id: "workday", label: "Workday" },
  { id: "bursty", label: "Bursty" },
];

const PRESET_PATTERNS = {
  always: Array(24).fill(1),
  workday: [
    0.1, 0.08, 0.08, 0.08, 0.1, 0.15, 0.25, 0.45, 0.85, 1, 1, 0.95, 0.9, 1, 1,
    0.95, 0.85, 0.6, 0.35, 0.2, 0.15, 0.12, 0.1, 0.1,
  ],
  bursty: [
    0.05, 0.05, 0.1, 0.05, 0.05, 0.12, 0.2, 0.15, 0.65, 0.9, 0.45, 0.2, 0.3,
    0.85, 1, 0.55, 0.25, 0.15, 0.4, 0.2, 0.1, 0.08, 0.05, 0.05,
  ],
};

const platformId = ref("linux");
const tierId = ref("med");
const computers = ref(12);
const activePreset = ref("bursty");
const hourRatios = ref([...PRESET_PATTERNS.bursty]);
const painting = ref(false);

const currentPlatform = computed(
  () => PLATFORMS.find((p) => p.id === platformId.value) || PLATFORMS[0],
);

const activeTiers = computed(() => currentPlatform.value.tiers);

const currentTier = computed(
  () => activeTiers.value.find((t) => t.id === tierId.value) || activeTiers.value[0],
);

function selectPlatform(id) {
  platformId.value = id;
  if (!activeTiers.value.some((t) => t.id === tierId.value)) {
    tierId.value = activeTiers.value[0].id;
  }
}

function applyPreset(id) {
  activePreset.value = id;
  hourRatios.value = [...PRESET_PATTERNS[id]];
}

function paintBarFromEvent(e, idx) {
  const col = e.currentTarget;
  const rect = col.getBoundingClientRect();
  const rel = 1 - (e.clientY - rect.top) / rect.height;
  const clamped = Math.max(0.04, Math.min(1, rel));
  hourRatios.value[idx] = clamped;
  activePreset.value = "";
}

function startPaintBar(e, idx) {
  painting.value = true;
  paintBarFromEvent(e, idx);
}

function movePaintBar(e, idx) {
  if (!painting.value) return;
  paintBarFromEvent(e, idx);
}

function stopPainting() {
  painting.value = false;
}

function formatHour(h) {
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
}

const peakCount = computed(() => {
  const maxRatio = Math.max(...hourRatios.value, 0);
  return Math.max(1, Math.round(maxRatio * computers.value));
});

const avgHoursPerDay = computed(() => {
  const sum = hourRatios.value.reduce((acc, r) => acc + r, 0);
  return sum;
});

const hourlyCost = computed(() => {
  if (currentPlatform.value.billing !== "hourly") return 0;
  const dailyCompHours = hourRatios.value.reduce((acc, r) => acc + r * computers.value, 0);
  return Math.round(dailyCompHours * 30 * currentTier.value.hourly);
});

const monthlyCap = computed(() => {
  if (currentPlatform.value.billing !== "hourly") return 0;
  return Math.round(computers.value * currentTier.value.cap);
});

const estimatedMonthly = computed(() => {
  if (currentPlatform.value.billing === "monthly") {
    return computers.value * currentTier.value.monthly;
  }
  return Math.min(hourlyCost.value, monthlyCap.value);
});

const formattedEstimate = computed(() => estimatedMonthly.value.toLocaleString());
</script>

<style scoped>
.calc-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(260px, 0.85fr);
  gap: 36px;
  align-items: start;
}

.calc-controls {
  display: flex;
  flex-direction: column;
  gap: 26px;
}

.calc-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.calc-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
}

.calc-row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.calc-big-num {
  font-size: 20px;
  font-weight: 600;
  font-family: var(--font-ui);
  color: var(--text);
}

/* Platform cards */
.calc-platform-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.calc-plat-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 13px 14px;
  border-radius: 8px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  color: var(--text);
  font-family: inherit;
  cursor: pointer;
  transition: background 0.14s, border-color 0.14s, color 0.14s;
}

.calc-plat-card:hover {
  border-color: var(--border2);
}

.calc-plat-card.active {
  background: #ffffff;
  border-color: #ffffff;
  color: #0b0b0c;
}

.calc-plat-name {
  font-size: 13px;
  font-weight: 600;
}

.calc-plat-sub {
  font-size: 11px;
  color: var(--muted);
}

.calc-plat-card.active .calc-plat-sub {
  color: #52525b;
}

/* Range Slider */
.calc-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  background: var(--border);
  border-radius: 999px;
  outline: none;
  cursor: pointer;
}

.calc-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #ffffff;
  border: 2px solid var(--bg);
  cursor: pointer;
}

.calc-slider::-moz-range-thumb {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #ffffff;
  border: 2px solid var(--bg);
  cursor: pointer;
}

.calc-slider-ticks {
  display: flex;
  justify-content: space-between;
  font-family: var(--font-ui);
  font-size: 10.5px;
  color: var(--text-faint);
}

/* Presets & Bar Chart */
.calc-presets {
  display: flex;
  align-items: center;
  gap: 12px;
}

.calc-preset-btn {
  background: transparent;
  border: none;
  padding: 2px 0;
  color: var(--muted);
  font-family: inherit;
  font-size: 11.5px;
  cursor: pointer;
  border-bottom: 1px solid transparent;
}

.calc-preset-btn:hover {
  color: var(--text);
}

.calc-preset-btn.active {
  color: var(--text);
  border-bottom-color: var(--text);
}

.calc-chart-sub {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--text-faint);
}

.calc-chart-cap {
  font-family: var(--font-ui);
}

.calc-bars {
  height: 112px;
  display: grid;
  grid-template-columns: repeat(24, minmax(0, 1fr));
  gap: 4px;
  padding-top: 8px;
  border-top: 1px dashed var(--card-border);
  border-bottom: 1px solid var(--border);
  touch-action: none;
}

.calc-bar-col {
  height: 100%;
  display: flex;
  align-items: flex-end;
  cursor: ns-resize;
}

.calc-bar-track {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: flex-end;
}

.calc-bar-fill {
  width: 100%;
  background: #71717a;
  border-radius: 2px 2px 0 0;
  transition: background 0.1s;
}

.calc-bar-col:hover .calc-bar-fill {
  background: #ededed;
}

.calc-axis {
  display: flex;
  justify-content: space-between;
  font-family: var(--font-ui);
  font-size: 10px;
  color: var(--text-faint);
}

/* Size tiers */
.calc-tiers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.calc-tier-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  color: var(--text);
  font-family: inherit;
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s;
}

.calc-tier-card:hover {
  border-color: var(--border2);
}

.calc-tier-card.active {
  border-color: #ffffff;
  background: var(--surface2);
}

.calc-tier-name {
  font-size: 12.5px;
  font-weight: 600;
}

.calc-tier-price {
  font-family: var(--font-ui);
  font-size: 11.5px;
  color: var(--text-secondary);
}

.calc-tier-spec {
  font-size: 11px;
  color: var(--muted);
}

/* Right Summary */
.calc-summary {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-card);
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.calc-est-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.calc-est-amount {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}

.calc-est-val {
  font-size: 46px;
  font-weight: 600;
  letter-spacing: -0.03em;
  color: var(--text);
  line-height: 1;
}

.calc-est-per {
  font-size: 13px;
  color: var(--muted);
}

.calc-breakdown {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid var(--card-border);
}

.calc-line {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 12.5px;
  color: var(--muted);
}

.calc-line strong {
  color: var(--text);
  font-weight: 500;
  font-family: var(--font-ui);
}

.calc-footnote {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}

.calc-launch-btn {
  width: 100%;
  background: #ffffff;
  color: #0b0b0c;
  border: none;
  border-radius: 8px;
  padding: 11px 16px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s;
}

.calc-launch-btn:hover {
  background: #e4e4e7;
}

@media (max-width: 860px) {
  .calc-grid {
    grid-template-columns: 1fr;
  }
}
</style>
