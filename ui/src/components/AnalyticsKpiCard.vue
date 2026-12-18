<template>
  <AnalyticsCard :badge="badge" compact class="kpi-card">
    <template #header>
      <span class="kpi-label">{{ label }}</span>
    </template>

    <div class="kpi-main">
      <div class="kpi-value">{{ value }}</div>
      <div
        v-if="delta"
        class="kpi-delta"
        :class="`kpi-delta--${delta.tone || 'neutral'}`"
      >
        {{ delta.text }}
      </div>
    </div>

    <div v-if="bars && bars.length" class="kpi-bars" aria-label="Activity trend bars">
      <div
        v-for="(bar, idx) in bars"
        :key="bar.label || idx"
        class="kpi-bar"
        :class="{ 'kpi-bar--empty': bar.count === 0 }"
        :style="{ height: `${bar.heightPct}%` }"
        :title="`${bar.label}: ${bar.count}`"
      />
    </div>

    <template v-if="subtext && !(bars && bars.length)" #footer>
      <span class="kpi-subtext">{{ subtext }}</span>
    </template>
  </AnalyticsCard>
</template>

<script setup>
import AnalyticsCard from "./AnalyticsCard.vue";

/**
 * Reusable KPI summary card with uppercase label, bold tabular value,
 * optional status badge, trend delta pill, and either a mini purple bar chart
 * or a muted descriptive subtext footer.
 */
defineProps({
  label: { type: String, required: true },
  value: { type: [String, Number], required: true },
  delta: { type: Object, default: null }, // { text: string, tone?: 'positive'|'negative'|'neutral' }
  badge: { type: Object, default: null }, // { text: string, tone?: string }
  bars: { type: Array, default: null }, // [{ label, count, heightPct }]
  subtext: { type: String, default: "" },
});
</script>

<style scoped>
.kpi-card {
  min-height: 126px;
}

.kpi-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.kpi-main {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.kpi-value {
  font-size: 28px;
  font-weight: var(--heading-weight);
  color: var(--text-heading);
  line-height: 1.05;
  letter-spacing: var(--heading-tracking);
  font-variant-numeric: tabular-nums;
}

.kpi-delta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 500;
  padding: 2px 9px;
  border-radius: 9999px;
  border: 1px solid transparent;
  font-variant-numeric: tabular-nums;
}

.kpi-delta--positive {
  background: rgba(34, 197, 94, 0.1);
  border-color: rgba(34, 197, 94, 0.24);
  color: #4ade80;
}

.kpi-delta--negative {
  background: rgba(239, 68, 68, 0.1);
  border-color: rgba(239, 68, 68, 0.24);
  color: #f87171;
}

.kpi-delta--neutral {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.09);
  color: #d4d4d8;
}

.kpi-bars {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  height: 32px;
  margin-top: 12px;
  padding-top: 4px;
}

.kpi-bar {
  flex: 1;
  min-width: 4px;
  border-radius: 3px 3px 1px 1px;
  background: linear-gradient(180deg, #d4d4d8 0%, #71717a 100%);
  transition: height 0.35s ease, filter 0.15s ease;
  cursor: default;
}

.kpi-bar--empty {
  background: rgba(255, 255, 255, 0.06);
}

.kpi-bar:hover {
  filter: brightness(1.16);
}

.kpi-subtext {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--muted);
}
</style>
