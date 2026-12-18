<template>
  <AnalyticsCard :title="title" :subtitle="subtitle">
    <div v-if="shadedItems.length" class="vbar-chart">
      <div
        v-for="item in shadedItems"
        :key="item.label"
        class="vbar-col"
        :title="`${item.label}: ${item.pct}% (${formatCount(item.count)})`"
      >
        <span class="vbar-val">{{ item.pct }}%</span>
        <div class="vbar-track">
          <div
            class="vbar-fill"
            :style="{
              height: `${item.heightPct}%`,
              background: item.color,
            }"
          />
        </div>
        <span class="vbar-label">{{ item.label }}</span>
      </div>
    </div>

    <template v-if="footerPrefix || footerHighlight || footerSuffix" #footer>
      <span>{{ footerPrefix }}</span>
      <span v-if="footerHighlight" class="vbar-highlight">{{ footerHighlight }}</span>
      <span v-if="footerSuffix">{{ footerSuffix }}</span>
    </template>
  </AnalyticsCard>
</template>

<script setup>
import { computed } from "vue";
import AnalyticsCard from "./AnalyticsCard.vue";
import { formatCount, generateMonochromeShades } from "../helpers/utils.js";

/**
 * Reusable vertical bar chart card with a monochrome color ramp
 * shaded from deepest/thickest on the leading bar to lightest on the tail.
 */
const props = defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: "" },
  items: { type: Array, default: () => [] }, // [{ label, count, pct, color? }]
  hue: { type: Number, default: 262 },
  footerPrefix: { type: String, default: "" },
  footerHighlight: { type: String, default: "" },
  footerSuffix: { type: String, default: "" },
});

const shadedItems = computed(() => {
  if (!props.items.length) return [];
  const shades = generateMonochromeShades(props.items.length, { hue: props.hue });
  const maxPct = Math.max(1, ...props.items.map((item) => item.pct));

  return props.items.map((item, idx) => ({
    ...item,
    color: item.color || shades[idx],
    heightPct: item.pct > 0 ? Math.max(12, Math.round((item.pct / maxPct) * 100)) : 4,
  }));
});
</script>

<style scoped>
.vbar-chart {
  display: flex;
  align-items: stretch;
  gap: 10px;
  height: 92px;
  padding-top: 2px;
}

.vbar-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  cursor: default;
}

.vbar-val {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-heading);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.vbar-track {
  flex: 1;
  width: 100%;
  max-width: 34px;
  display: flex;
  align-items: flex-end;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 6px;
  overflow: hidden;
}

.vbar-fill {
  width: 100%;
  border-radius: 6px 6px 2px 2px;
  transition: height 0.45s cubic-bezier(0.4, 0, 0.2, 1), filter 0.15s ease;
}

.vbar-col:hover .vbar-fill {
  filter: brightness(1.14);
}

.vbar-label {
  width: 100%;
  text-align: center;
  font-size: 11px;
  color: var(--text-body);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.1;
}

.vbar-highlight {
  color: var(--text-strong);
  font-weight: 600;
}
</style>
