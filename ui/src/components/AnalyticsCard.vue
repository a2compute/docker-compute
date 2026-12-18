<template>
  <section class="ana-card" :class="{ 'ana-card--compact': compact }">
    <header v-if="title || subtitle || badge || $slots.header" class="ana-card-hd">
      <div class="ana-card-title-wrap">
        <slot name="header">
          <h3 class="ana-card-title">
            <span>{{ title }}</span>
            <span v-if="subtitle" class="ana-card-subtitle">· {{ subtitle }}</span>
          </h3>
        </slot>
      </div>
      <span
        v-if="badge"
        class="ana-card-badge"
        :class="`ana-card-badge--${badge.tone || 'neutral'}`"
      >
        {{ badge.text }}
      </span>
    </header>

    <div class="ana-card-body">
      <slot />
    </div>

    <footer v-if="$slots.footer" class="ana-card-ft">
      <slot name="footer" />
    </footer>
  </section>
</template>

<script setup>
/**
 * Reusable dark Bento card container for analytics panels.
 * Supports a header with optional dot-separated subtitle, a status badge,
 * main content slot, and an insight footer slot.
 */
defineProps({
  title: { type: String, default: "" },
  subtitle: { type: String, default: "" },
  badge: { type: Object, default: null }, // { text: string, tone?: 'danger'|'warning'|'success'|'purple'|'neutral' }
  compact: { type: Boolean, default: false },
});
</script>

<style scoped>
.ana-card {
  background: #111113;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 16px;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  transition: border-color 0.18s ease;
  min-width: 0;
}

.ana-card:hover {
  border-color: rgba(255, 255, 255, 0.14);
}

.ana-card--compact {
  padding: 15px 17px;
  gap: 8px;
}

.ana-card-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.ana-card-title-wrap {
  min-width: 0;
}

.ana-card-title {
  font-size: 13.5px;
  font-weight: var(--heading-weight);
  color: var(--text-heading);
  line-height: 1.3;
  letter-spacing: var(--heading-tracking);
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 5px;
}

.ana-card-subtitle {
  font-weight: 500;
  color: var(--muted);
}

.ana-card-badge {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  padding: 2px 9px;
  border-radius: 9999px;
  flex-shrink: 0;
  border: 1px solid transparent;
}

.ana-card-badge--danger {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.28);
  color: #f87171;
}

.ana-card-badge--warning {
  background: rgba(245, 158, 11, 0.12);
  border-color: rgba(245, 158, 11, 0.28);
  color: #fbbf24;
}

.ana-card-badge--success {
  background: rgba(34, 197, 94, 0.12);
  border-color: rgba(34, 197, 94, 0.26);
  color: #4ade80;
}

.ana-card-badge--purple,
.ana-card-badge--neutral {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.1);
  color: #b4b4bc;
}

.ana-card-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.ana-card-ft {
  font-size: var(--text-size-sm);
  color: var(--text-body);
  line-height: var(--text-leading-sm);
  margin-top: auto;
}
</style>
