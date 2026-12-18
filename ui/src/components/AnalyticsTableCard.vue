<template>
  <AnalyticsCard :title="title" :subtitle="subtitle">
    <div v-if="rows.length" class="ana-table">
      <div class="ana-table-hd" :style="{ gridTemplateColumns: gridTemplate }">
        <span
          v-for="col in columns"
          :key="col.key"
          class="ana-th"
          :class="{ 'ana-th--right': col.align === 'right' }"
        >
          {{ col.label }}
        </span>
      </div>

      <div
        v-for="(row, rIdx) in rows"
        :key="row.id || rIdx"
        class="ana-table-row"
        :style="{ gridTemplateColumns: gridTemplate }"
      >
        <span
          v-for="col in columns"
          :key="col.key"
          class="ana-td"
          :class="[
            { 'ana-td--right': col.align === 'right' },
            col.tone ? `ana-td--${col.tone}` : '',
          ]"
        >
          {{ row[col.key] }}
        </span>
      </div>
    </div>

    <div v-else class="ana-table-empty">{{ emptyText }}</div>

    <template v-if="footerText || footerHighlight" #footer>
      <span>{{ footerText }}</span>
      <span
        v-if="footerHighlight"
        class="ana-table-highlight"
        :class="`ana-table-highlight--${footerTone}`"
      >
        {{ footerHighlight }}
      </span>
    </template>
  </AnalyticsCard>
</template>

<script setup>
import { computed } from "vue";
import AnalyticsCard from "./AnalyticsCard.vue";

/**
 * Reusable compact tabular analytics card with configurable column alignments,
 * monospace/accent cell tones, and an insight footer line.
 */
const props = defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: "" },
  columns: { type: Array, required: true }, // [{ key, label, align?, tone?, width? }]
  rows: { type: Array, default: () => [] },
  emptyText: { type: String, default: "No data recorded." },
  footerText: { type: String, default: "" },
  footerHighlight: { type: String, default: "" },
  footerTone: { type: String, default: "warning" }, // 'warning' | 'purple' | 'success'
});

const gridTemplate = computed(() =>
  props.columns.map((c) => c.width || (c.align === "right" ? "auto" : "1fr")).join(" "),
);
</script>

<style scoped>
.ana-table {
  display: flex;
  flex-direction: column;
}

.ana-table-hd,
.ana-table-row {
  display: grid;
  align-items: center;
  gap: 12px;
}

.ana-table-hd {
  padding-bottom: 8px;
  border-bottom: 1px solid #1e1e2a;
}

.ana-th {
  font-size: 10px;
  font-weight: 600;
  color: #6b6b82;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.ana-th--right,
.ana-td--right {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.ana-table-row {
  padding: 8px 0;
  border-bottom: 1px solid rgba(30, 30, 42, 0.55);
}

.ana-table-row:last-child {
  border-bottom: none;
}

.ana-td {
  font-size: 12px;
  color: #d4d4e0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ana-td--purple {
  font-family: var(--font-ui);
  font-weight: 600;
  color: #a78bfa;
}

.ana-td--green {
  font-weight: 600;
  color: #4ade80;
}

.ana-td--muted {
  color: #9e9eb4;
}

.ana-table-empty {
  color: #5b5b70;
  font-size: 12px;
  padding: 20px 0;
}

.ana-table-highlight {
  font-weight: 600;
}

.ana-table-highlight--warning {
  color: #fbbf24;
}

.ana-table-highlight--purple {
  color: #a78bfa;
}

.ana-table-highlight--success {
  color: #4ade80;
}
</style>
