<template>
  <div class="app-toast">
    <!-- pending / progress: same three-dot spinner as the creation toast -->
    <div v-if="isPending" class="toast-spinner"><span /><span /><span /></div>
    <!-- success: same green circle check as the creation toast -->
    <div v-else-if="toast.type === 'success'" class="toast-check">✓</div>
    <!-- error: same circle, red instead of green -->
    <div
      v-else-if="toast.type === 'error'"
      class="toast-check toast-check--error"
    >
      ✕
    </div>
    <!-- info: neutral dot -->
    <div v-else class="toast-dot" />

    <div class="toast-content">
      <div class="toast-title">{{ toast.title }}</div>
      <div v-if="toast.subtitle" class="toast-subtitle">
        {{ toast.subtitle }}
      </div>
    </div>

    <button
      class="toast-close-btn"
      @click.stop="store.remove(toast.id)"
      aria-label="Dismiss"
    >
      ✕
    </button>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useToastStore } from "../stores/useToastStore.js";

const props = defineProps({ toast: { type: Object, required: true } });
const store = useToastStore();
const isPending = computed(
  () => props.toast.type === "pending" || props.toast.type === "progress",
);
</script>

<style scoped>
/* Card shell — identical to .creation-toast but position:static (container handles positioning) */
.app-toast {
  background: var(--surface2);
  border: 1px solid var(--border);
  box-shadow:
    0 12px 32px rgba(0, 0, 0, 0.5),
    0 0 0 1px rgba(255, 255, 255, 0.05);
  border-radius: var(--radius-card);
  padding: 12px 16px;
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 260px;
  max-width: 380px;
  backdrop-filter: blur(12px);
  font-family: var(--font-sans);
}

/* Spinner — identical to .toast-spinner */
.toast-spinner {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}
.toast-spinner span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #6366f1;
  animation: bounce 0.9s ease-in-out infinite;
}
.toast-spinner span:nth-child(2) {
  animation-delay: 0.15s;
}
.toast-spinner span:nth-child(3) {
  animation-delay: 0.3s;
}

/* Check badge — identical to .toast-check */
.toast-check {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #22c55e;
  color: #000000;
  font-size: 13px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.toast-check--error {
  background: #ef4444;
  color: #ffffff;
}

/* Info dot */
.toast-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #3f3f46;
  flex-shrink: 0;
}

/* Body — identical to .toast-content */
.toast-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.toast-title {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: 600;
  color: var(--text-heading);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.toast-subtitle {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
}

/* Close button — identical to .toast-close-btn */
.toast-close-btn {
  background: transparent;
  border: none;
  color: #71717a;
  font-size: 13px;
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  line-height: 1;
  transition: color 0.15s;
  flex-shrink: 0;
}
.toast-close-btn:hover {
  color: #ffffff;
}
</style>
