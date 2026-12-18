<template>
  <AnalyticsCard :title="title" :subtitle="subtitle">
    <div class="ranked-list">
      <div
        v-for="(item, idx) in items"
        :key="item.label || idx"
        class="ranked-row"
      >
        <div class="ranked-top">
          <div class="ranked-name-wrap">
            <span class="ranked-name">{{ item.label }}</span>
            <span v-if="item.sublabel" class="ranked-sub">{{ item.sublabel }}</span>
          </div>
          <span class="ranked-val" :style="{ color: valueColor }">{{ item.valueText }}</span>
        </div>
        <div class="ranked-track">
          <div
            class="ranked-fill"
            :style="{
              width: `${Math.min(100, Math.max(2, item.pct))}%`,
              background: barColor,
            }"
          />
        </div>
      </div>
    </div>
  </AnalyticsCard>
</template>

<script setup>
import AnalyticsCard from "./AnalyticsCard.vue";

/**
 * Reusable ranked metric list with inline sublabels, right-aligned accent values,
 * and thin horizontal progress bars underneath each item.
 */
defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: "" },
  items: { type: Array, default: () => [] }, // [{ label, sublabel?, valueText, pct }]
  barColor: { type: String, default: "#34d399" },
  valueColor: { type: String, default: "#4ade80" },
});
</script>

<style scoped>
.ranked-list {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.ranked-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.ranked-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.ranked-name-wrap {
  display: flex;
  align-items: baseline;
  gap: 7px;
  min-width: 0;
}

.ranked-name {
  font-size: 12px;
  font-weight: 600;
  color: #e4e4ec;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ranked-sub {
  font-size: 10.5px;
  color: #6b6b82;
  white-space: nowrap;
}

.ranked-val {
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.ranked-track {
  height: 4px;
  background: #1c1c28;
  border-radius: 3px;
  overflow: hidden;
}

.ranked-fill {
  height: 100%;
  border-radius: 3px;
  transition: width 0.45s cubic-bezier(0.4, 0, 0.2, 1);
}
</style>
