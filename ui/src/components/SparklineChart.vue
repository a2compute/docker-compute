<!--
  Monochrome interactive SVG Area/Sparkline chart.
  Supports single or dual series (solid + optional dashed secondary line),
  subtle gray area fills, horizontal reference gridlines, and hover scrub tooltips.
-->
<template>
  <div
    class="telemetry-chart"
    :class="{ fill: fillHeight }"
    @mousemove="onMouseMove"
    @mouseleave="hoverIdx = null"
  >
    <svg
      ref="svgRef"
      class="telemetry-svg"
      :style="fillHeight ? undefined : { height: height + 'px' }"
      :viewBox="`0 0 ${W} ${H}`"
      preserveAspectRatio="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient
          v-for="(s, idx) in computedSeries"
          :key="s.gradId"
          :id="s.gradId"
          x1="0"
          y1="0"
          x2="0"
          y2="1"
        >
          <stop
            offset="0%"
            :stop-color="s.fillColor"
            :stop-opacity="idx === 0 ? 0.16 : 0.08"
          />
          <stop offset="100%" :stop-color="s.fillColor" stop-opacity="0.0" />
        </linearGradient>
      </defs>

      <!-- Subtle dashed reference gridlines -->
      <line
        v-for="gy in gridLines"
        :key="gy"
        x1="0"
        :x2="W"
        :y1="gy"
        :y2="gy"
        class="chart-grid-line"
      />

      <!-- Area fills + smooth curves -->
      <g v-for="s in computedSeries" :key="s.key">
        <path
          v-if="s.points.length > 1"
          :d="s.areaPath"
          :fill="`url(#${s.gradId})`"
        />
        <path
          v-if="s.points.length > 1"
          :d="s.linePath"
          fill="none"
          :stroke="s.color"
          :stroke-width="s.dashed ? 1.4 : 1.6"
          :stroke-dasharray="s.dashed ? '4 3' : undefined"
          stroke-linecap="round"
          stroke-linejoin="round"
          vector-effect="non-scaling-stroke"
        />
      </g>

      <!-- Hover vertical crosshair -->
      <line
        v-if="hoverX !== null"
        :x1="hoverX"
        :x2="hoverX"
        :y1="PAD"
        :y2="H - PAD"
        class="chart-crosshair"
        vector-effect="non-scaling-stroke"
      />
    </svg>

    <!-- Non-stretched sample indicator dots -->
    <template v-for="s in computedSeries" :key="'dot-' + s.key">
      <span
        v-if="hoverIdx === null && s.lastPoint"
        class="chart-dot live"
        :style="{
          left: (s.lastPoint.x / W) * 100 + '%',
          top: (s.lastPoint.y / H) * 100 + '%',
          '--dot-color': s.color,
        }"
      />
      <span
        v-if="hoverIdx !== null && s.points[hoverIdx]"
        class="chart-dot hovered"
        :style="{
          left: (s.points[hoverIdx].x / W) * 100 + '%',
          top: (s.points[hoverIdx].y / H) * 100 + '%',
          '--dot-color': s.color,
        }"
      />
    </template>

    <!-- Hover readout tooltip -->
    <div
      v-if="hoverIdx !== null && hoverTooltipItems.length > 0"
      class="chart-tooltip"
      :class="{ flip: hoverPct > 65 }"
      :style="{ left: hoverPct + '%' }"
    >
      <div
        v-for="item in hoverTooltipItems"
        :key="item.label"
        class="chart-tooltip-row"
      >
        <i
          :class="{ dashed: item.dashed }"
          :style="{ background: item.color }"
        />
        <span v-if="hoverTooltipItems.length > 1" class="tt-name">{{ item.label }}</span>
        <span class="tt-val">{{ item.value }}</span>
      </div>
    </div>

    <!-- Subtle top-right scale ceiling -->
    <span v-if="showScale && maxLen > 0" class="chart-scale-max">
      {{ fmt(effectiveMax) }}
    </span>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";

const props = defineProps({
  label: { type: String, default: "" },
  data: { type: Array, default: () => [] },
  color: { type: String, default: "#a1a1aa" },
  /** Optional multi-series: [{ key, label, data: number[], color?: string, dashed?: boolean }] */
  series: { type: Array, default: null },
  unit: { type: String, default: "" },
  formatValue: { type: Function, default: null },
  softMax: { type: Number, default: null },
  height: { type: Number, default: 96 },
  fillHeight: { type: Boolean, default: false },
  showScale: { type: Boolean, default: true },
});

const W = 280;
const H = 96;
const PAD = 6;

const svgRef = ref(null);
const hoverIdx = ref(null);
const uid = Math.random().toString(36).slice(2, 7);

const gridLines = [
  PAD + (H - PAD * 2) * 0.25,
  PAD + (H - PAD * 2) * 0.5,
  PAD + (H - PAD * 2) * 0.75,
];

const normalizedSeries = computed(() => {
  if (Array.isArray(props.series) && props.series.length > 0) {
    return props.series.map((s, idx) => ({
      key: s.key || `s-${idx}`,
      label: s.label || `Series ${idx + 1}`,
      data: Array.isArray(s.data) ? s.data : [],
      color: s.color || (idx === 0 ? "#a1a1aa" : "#71717a"),
      fillColor: "#a1a1aa",
      dashed: Boolean(s.dashed),
      gradId: `tc-${uid}-${idx}`,
    }));
  }
  return [
    {
      key: "primary",
      label: props.label || "Value",
      data: Array.isArray(props.data) ? props.data : [],
      color: props.color,
      fillColor: "#a1a1aa",
      dashed: false,
      gradId: `tc-${uid}-0`,
    },
  ];
});

const maxLen = computed(() =>
  normalizedSeries.value.reduce((m, s) => Math.max(m, s.data.length), 0),
);

const effectiveMax = computed(() => {
  let maxVal = 0;
  for (const s of normalizedSeries.value) {
    for (const v of s.data) {
      if (v > maxVal) maxVal = v;
    }
  }
  return Math.max(props.softMax ?? 0, maxVal * 1.08, 0.001);
});

function buildSmoothPath(pts) {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(2);
    d += ` C ${cx},${p0.y.toFixed(2)} ${cx},${p1.y.toFixed(2)} ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`;
  }
  return d;
}

const computedSeries = computed(() => {
  const max = effectiveMax.value;
  const baseline = H - PAD;
  return normalizedSeries.value.map((s) => {
    const n = s.data.length;
    const pts = s.data.map((v, i) => ({
      x: n === 1 ? W - PAD : PAD + (i / (n - 1)) * (W - PAD * 2),
      y: PAD + (1 - Math.min(Math.max(v, 0), max) / max) * (H - PAD * 2),
      raw: v,
    }));
    const linePath = buildSmoothPath(pts);
    const areaPath =
      pts.length > 1
        ? `${linePath} L ${pts[pts.length - 1].x.toFixed(2)},${baseline} L ${pts[0].x.toFixed(2)},${baseline} Z`
        : "";
    return {
      ...s,
      points: pts,
      lastPoint: pts.length ? pts[pts.length - 1] : null,
      linePath,
      areaPath,
    };
  });
});

const fmt = (v) =>
  props.formatValue ? props.formatValue(v) : `${v.toFixed(1)}${props.unit}`;

const hoverX = computed(() => {
  if (hoverIdx.value === null) return null;
  const first = computedSeries.value.find((s) => s.points[hoverIdx.value]);
  return first ? first.points[hoverIdx.value].x : null;
});

const hoverPct = computed(() => {
  if (hoverX.value === null) return 0;
  return (hoverX.value / W) * 100;
});

const hoverTooltipItems = computed(() => {
  if (hoverIdx.value === null) return [];
  const items = [];
  for (const s of computedSeries.value) {
    const pt = s.points[hoverIdx.value];
    if (pt) {
      items.push({
        label: s.label,
        color: s.color,
        dashed: s.dashed,
        value: fmt(pt.raw),
      });
    }
  }
  return items;
});

function onMouseMove(e) {
  const len = maxLen.value;
  if (len < 2 || !svgRef.value) {
    hoverIdx.value = null;
    return;
  }
  const rect = svgRef.value.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
  hoverIdx.value = Math.round(ratio * (len - 1));
}
</script>

<style scoped>
.telemetry-chart {
  position: relative;
  width: 100%;
  user-select: none;
  cursor: crosshair;
}

.telemetry-chart.fill {
  flex: 1;
  min-height: 76px;
  height: 100%;
}

.telemetry-svg {
  width: 100%;
  display: block;
  overflow: visible;
}

.telemetry-chart.fill .telemetry-svg {
  height: 100%;
}

.chart-grid-line {
  stroke: rgba(255, 255, 255, 0.045);
  stroke-width: 1;
  stroke-dasharray: 2 4;
  vector-effect: non-scaling-stroke;
}

.chart-crosshair {
  stroke: rgba(255, 255, 255, 0.22);
  stroke-width: 1;
  stroke-dasharray: 2 3;
}

.chart-dot {
  position: absolute;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dot-color);
  transform: translate(-50%, -50%);
  pointer-events: none;
  box-shadow: 0 0 0 2px var(--bg-inset);
}

.chart-dot.hovered {
  width: 7px;
  height: 7px;
  box-shadow: 0 0 0 2px var(--card-bg);
}

.chart-tooltip {
  position: absolute;
  top: 4px;
  transform: translateX(8px);
  padding: 4px 8px;
  border-radius: 5px;
  background: var(--bg-chrome);
  border: 1px solid var(--border);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);
  pointer-events: none;
  z-index: 5;
  display: flex;
  flex-direction: column;
  gap: 2px;
  white-space: nowrap;
}

.chart-tooltip.flip {
  transform: translateX(calc(-100% - 8px));
}

.chart-tooltip-row {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: var(--font-ui);
  font-size: 10.5px;
}

.chart-tooltip-row i {
  width: 6px;
  height: 2px;
  border-radius: 1px;
  display: block;
}

.tt-name {
  color: var(--muted);
}

.tt-val {
  color: var(--text);
  font-weight: 500;
}

.chart-scale-max {
  position: absolute;
  top: 2px;
  right: 2px;
  font-family: var(--font-ui);
  font-size: 9.5px;
  color: var(--text-faint);
  pointer-events: none;
}
</style>
