<template>
  <div class="view-only-wrap">
    <ComputerDisplay
      v-if="agent"
      :hostname="agent.hostname"
      :port="agent.port"
      :password="agent.password"
      :name="agent.name"
      :container-name="agent.containerId || agent.name"
      :read-only="!canGui"
      :can-control="canGui"
      :can-lifecycle="false"
      :is-owner="authStore.isOwner"
      :pending="!!agent.pending"
      :type="agent.type || 'desktop'"
      :width="agent.width || 1024"
      :height="agent.height || 768"
      :kiosk="true"
    />
    <div v-else class="not-found">
      <p>Computer not found.</p>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import ComputerDisplay from "../components/ComputerDisplay.vue";

const props = defineProps({ id: String });
const authStore = useAuthStore();
const containerStore = useContainerStore();
const agent = computed(() => containerStore.getContainer(props.id));
const canGui = computed(() => authStore.hasPermission(agent.value, "pc:gui"));
</script>

<style scoped>
.view-only-wrap {
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #000;
}

.view-only-wrap :deep(.computer-display) {
  width: 100%;
  height: 100%;
  border-radius: 0;
  border: none;
}

.not-found {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: #555;
  font-family: var(--font-ui);
}
</style>
