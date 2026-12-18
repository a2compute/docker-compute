<template>
  <Teleport to="body">
    <Transition name="cd">
      <div
        v-if="state.visible"
        class="cd-backdrop"
        @click.self="_doCancel"
        @keydown.esc="_doCancel"
      >
        <div
          class="cd-dialog"
          role="alertdialog"
          aria-modal="true"
          :aria-labelledby="'cd-title'"
          :aria-describedby="'cd-message'"
        >
          <div class="cd-header">
            <span id="cd-title">{{ state.title }}</span>
          </div>

          <div class="cd-body">
            <p id="cd-message" class="cd-message">{{ state.message }}</p>
          </div>

          <div class="cd-footer">
            <button class="cd-btn-cancel" @click="_doCancel">Cancel</button>
            <button
              class="cd-btn-confirm"
              :class="`cd-btn-confirm--${state.type}`"
              @click="_doConfirm"
            >
              {{ state.confirmLabel }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { useConfirm } from "../helpers/useConfirm.js";

const { state, _doConfirm, _doCancel } = useConfirm();
</script>

<style scoped>
/* --- Backdrop --- */
.cd-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  /* Above regular modals (1000), below toasts (10000) */
  z-index: 5000;
}

/* --- Dialog card --- */
.cd-dialog {
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  width: 400px;
  max-width: 90vw;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.6);
  overflow: hidden;
  font-family: var(--font-sans);
}

/* --- Header --- */
.cd-header {
  display: flex;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--card-border);
  font-size: var(--text-size-base);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

/* --- Body --- */
.cd-body {
  padding: 20px;
}

.cd-message {
  font-size: var(--text-size-sm);
  color: var(--text-body);
  line-height: var(--text-leading-sm);
  margin: 0;
}

/* --- Footer --- */
.cd-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 20px;
  border-top: 1px solid var(--card-border);
  background: var(--bg-chrome);
}

.cd-btn-cancel {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 13px;
  padding: 6px 14px;
  border-radius: var(--radius);
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s;
}
.cd-btn-cancel:hover {
  border-color: var(--border2);
  color: var(--text);
}

.cd-btn-confirm {
  border: none;
  font-size: 13px;
  font-weight: 600;
  padding: 6px 16px;
  border-radius: 6px;
  cursor: pointer;
  transition: opacity 0.15s;
}
.cd-btn-confirm:hover {
  opacity: 0.85;
}

/* danger — red, used for delete actions */
.cd-btn-confirm--danger {
  background: #ef4444;
  color: #fff;
}

/* warning — amber, for less destructive actions */
.cd-btn-confirm--warning {
  background: #f59e0b;
  color: #000;
}
</style>

<!-- Transition: fade + slight scale (consistent with existing modal animations) -->
<style>
.cd-enter-active,
.cd-leave-active {
  transition: opacity 0.2s ease;
}
.cd-enter-active .cd-dialog,
.cd-leave-active .cd-dialog {
  transition: transform 0.2s ease;
}
.cd-enter-from,
.cd-leave-to {
  opacity: 0;
}
.cd-enter-from .cd-dialog,
.cd-leave-to .cd-dialog {
  transform: scale(0.96);
}
</style>
