<template>
  <AnalyticsCard :title="title" :subtitle="subtitle">
    <div class="seg-track" v-if="segments.length">
      <div
        v-for="(seg, idx) in segments"
        :key="seg.label || idx"
        class="seg-slice"
        :style="{
          width: `${seg.pct}%`,
          background: seg.color,
        }"
        :title="`${seg.label}: ${seg.pct}% (${seg.count})`"
      >
        <span v-if="seg.pct >= 14" class="seg-inline-label">
          {{ seg.label }} {{ seg.pct }}%
        </span>
        <span v-else-if="seg.pct >= 7" class="seg-inline-label">
          {{ seg.pct }}%
        </span>
      </div>
    </div>

    <div v-if="hasCompactSegments" class="seg-legend">
      <span
        v-for="(seg, idx) in segments"
        :key="seg.label || idx"
        class="seg-legend-item"
      >
        <span class="seg-legend-dot" :style="{ background: seg.color }" />
        <span>{{ seg.label }} {{ seg.pct }}%</span>
      </span>
    </div>

    <template v-if="footerPrefix || footerHighlight || footerSuffix" #footer>
      <span>{{ footerPrefix }}</span>
      <span v-if="footerHighlight" class="seg-highlight">{{ footerHighlight }}</span>
      <span v-if="footerSuffix">{{ footerSuffix }}</span>
    </template>
  </AnalyticsCard>
</template>

<script setup>
import { computed } from "vue";
import AnalyticsCard from "./AnalyticsCard.vue";

/**
 * Reusable horizontal stacked proportion bar card with inline percentage labels,
 * automatic compact legend fallback for narrow slices, and insight footer.
 */
const props = defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: "" },
  segments: { type: Array, default: () => [] }, // [{ label, count, pct, color }]
  footerPrefix: { type: String, default: "" },
  footerHighlight: { type: String, default: "" },
  footerSuffix: { type: String, default: "" },
});

const hasCompactSegments = computed(() =>
  props.segments.some((seg) => seg.pct < 14),
);
</script>

<style scoped>
.seg-track {
  display: flex;
  width: 100%;
  height: 28px;
  border-radius: 8px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.05);
}

.seg-slice {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 6px;
  min-width: 2px;
  overflow: hidden;
  transition: width 0.45s cubic-bezier(0.4, 0, 0.2, 1);
}

.seg-inline-label {
  font-size: 11px;
  font-weight: 600;
  color: #09090b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.seg-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-top: 9px;
}

.seg-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--text-body);
}

.seg-legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  flex-shrink: 0;
}

.seg-highlight {
  color: var(--text-strong);
  font-weight: 600;
}
</style>
