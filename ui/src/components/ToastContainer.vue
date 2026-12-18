<template>
  <Teleport to="body">
    <!--
      Fixed bottom-right column. New toasts are appended to the END of the
      array and rendered last in the flex column, so they appear at the BOTTOM
      of the stack — older toasts rise upward naturally as new ones arrive.
    -->
    <div class="tc-wrap" aria-live="polite" aria-label="Notifications">
      <TransitionGroup name="tc" tag="div" class="tc-list">
        <AppToast v-for="t in store.toasts" :key="t.id" :toast="t" />
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup>
import { useToastStore } from "../stores/useToastStore.js";
import AppToast from "./AppToast.vue";

const store = useToastStore();
</script>

<!-- Container layout (scoped) -->
<style scoped>
.tc-wrap {
  position: fixed;
  bottom: 24px;
  right: 24px;
  z-index: 10000;
  pointer-events: none;
}

.tc-list {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: auto;
}
</style>

<!--
  Transition classes must be global because Vue's TransitionGroup applies them
  to child elements (AppToast instances) that live in a different component scope.
  The 'tc-' prefix makes the names unique enough to avoid collisions.
-->
<style>
.tc-enter-active {
  transition:
    opacity 0.2s ease,
    transform 0.22s ease;
}
.tc-leave-active {
  transition: opacity 0.15s ease;
}
.tc-enter-from {
  opacity: 0;
  transform: translateY(14px) scale(0.96);
}
.tc-leave-to {
  opacity: 0;
}
.tc-move {
  transition: transform 0.22s ease;
}
</style>
