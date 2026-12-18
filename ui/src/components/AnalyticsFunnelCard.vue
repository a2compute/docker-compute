<template>
  <AnalyticsCard :title="title" :subtitle="subtitle">
    <div class="funnel-list">
      <div
        v-for="stage in stages"
        :key="stage.key"
        class="funnel-row"
      >
        <div
          class="funnel-fill"
          :style="{ width: `${Math.max(4, stage.pctOfTotal)}%` }"
        />
        <span class="funnel-label">{{ stage.label }}</span>
        <div class="funnel-metrics">
          <span class="funnel-stat">
            {{ stage.pctOfTotal }}% · {{ formatCount(stage.count) }}
          </span>
          <span v-if="stage.dropPct !== null && stage.dropPct > 0" class="funnel-drop">
            -{{ stage.dropPct }}% drop
          </span>
        </div>
      </div>
    </div>

    <template v-if="footerPrefix || footerHighlight || footerSuffix" #footer>
      <span>{{ footerPrefix }}</span>
      <span v-if="footerHighlight" class="funnel-highlight">{{ footerHighlight }}</span>
      <span v-if="footerSuffix">{{ footerSuffix }}</span>
    </template>
  </AnalyticsCard>
</template>

<script setup>
import AnalyticsCard from "./AnalyticsCard.vue";
import { formatCount } from "../helpers/utils.js";

/**
 * Reusable horizontal funnel card displaying sequential conversion/retention stages
 * with purple fill bars, percentage + count metrics, and step drop-off badges.
 */
defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: "" },
  stages: { type: Array, default: () => [] }, // [{ key, label, count, pctOfTotal, dropPct }]
  footerPrefix: { type: String, default: "" },
  footerHighlight: { type: String, default: "" },
  footerSuffix: { type: String, default: "" },
});
</script>

<style scoped>
.funnel-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.funnel-row {
  position: relative;
  height: 30px;
  background: #1a1a26;
  border-radius: 6px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 11px;
  gap: 10px;
}

.funnel-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, #4b3887 0%, #6349ad 100%);
  border-radius: 6px;
  transition: width 0.45s cubic-bezier(0.4, 0, 0.2, 1);
  pointer-events: none;
}

.funnel-label {
  position: relative;
  z-index: 1;
  font-family: var(--font-ui);
  font-size: 11.5px;
  font-weight: 500;
  color: #f1f1f7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.funnel-metrics {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.funnel-stat {
  font-size: 11.5px;
  font-weight: 600;
  color: #a78bfa;
}

.funnel-drop {
  font-size: 10.5px;
  font-weight: 600;
  color: #f87171;
}

.funnel-highlight {
  color: #f87171;
  font-weight: 600;
}
</style>
