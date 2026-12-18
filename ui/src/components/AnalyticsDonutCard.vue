<template>
  <AnalyticsCard :title="title" :subtitle="subtitle">
    <div class="donut-row">
      <svg class="donut-svg" viewBox="0 0 80 80" aria-hidden="true">
        <circle
          cx="40"
          cy="40"
          r="30"
          fill="none"
          stroke="rgba(255, 255, 255, 0.07)"
          stroke-width="9"
        />
        <circle
          cx="40"
          cy="40"
          r="30"
          fill="none"
          :stroke="ringColor"
          stroke-width="9"
          stroke-linecap="round"
          :stroke-dasharray="circumference"
          :stroke-dashoffset="dashOffset"
          transform="rotate(-90 40 40)"
          class="donut-arc"
        />
      </svg>

      <div class="donut-info">
        <div class="donut-pct" :style="{ color: ringColor }">
          {{ formattedPct }}
        </div>
        <div class="donut-label">{{ metricLabel }}</div>
      </div>
    </div>

    <template v-if="footerItems && footerItems.length" #footer>
      <span
        v-for="(part, idx) in footerItems"
        :key="idx"
        :class="part.tone ? `donut-tone--${part.tone}` : ''"
      >
        {{ part.text }}
      </span>
    </template>
  </AnalyticsCard>
</template>

<script setup>
import { computed } from "vue";
import AnalyticsCard from "./AnalyticsCard.vue";

/**
 * Reusable SVG donut summary card showing a percentage ring beside
 * a bold metric callout and multi-tone footer summary.
 */
const props = defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: "" },
  percentage: { type: Number, default: 0 },
  metricLabel: { type: String, default: "" },
  ringColor: { type: String, default: "#d4d4d8" },
  footerItems: { type: Array, default: () => [] }, // [{ text: string, tone?: 'warning'|'danger'|'success'|'muted' }]
});

const RADIUS = 30;
const circumference = 2 * Math.PI * RADIUS;

const clampedPct = computed(() => Math.min(100, Math.max(0, Number(props.percentage) || 0)));
const dashOffset = computed(() => circumference * (1 - clampedPct.value / 100));
const formattedPct = computed(() => `${Math.round(clampedPct.value * 10) / 10}%`);
</script>

<style scoped>
.donut-row {
  display: flex;
  align-items: center;
  gap: 16px;
}

.donut-svg {
  width: 72px;
  height: 72px;
  flex-shrink: 0;
}

.donut-arc {
  transition: stroke-dashoffset 0.5s cubic-bezier(0.4, 0, 0.2, 1);
}

.donut-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.donut-pct {
  font-size: 22px;
  font-weight: var(--heading-weight);
  line-height: 1.1;
  letter-spacing: var(--heading-tracking);
  font-variant-numeric: tabular-nums;
}

.donut-label {
  font-size: 12px;
  color: var(--text-body);
  line-height: 1.3;
}

.donut-tone--warning {
  color: #fbbf24;
  font-weight: 600;
}

.donut-tone--danger {
  color: #f87171;
  font-weight: 600;
}

.donut-tone--success {
  color: #4ade80;
  font-weight: 600;
}
</style>
