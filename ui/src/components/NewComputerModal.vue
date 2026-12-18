<template>
  <Transition name="modal">
    <div
      v-if="modelValue"
      class="modal-backdrop"
      @click.self="$emit('update:modelValue', false)"
    >
      <div class="ui-modal">
        <div class="ui-modal-header">
          <h3 class="ui-modal-title">New Computer</h3>
          <button
            class="ui-circle-btn sm"
            :disabled="isAdding"
            @click="$emit('update:modelValue', false)"
            aria-label="Close"
          >
            <HugeiconsIcon :icon="Cancel01Icon" :size="14" />
          </button>
        </div>
        <div class="ui-modal-body">
          <div v-if="modalError" class="modal-error-banner">
            {{ modalError }}
          </div>
          <label class="ui-field">
            <span class="ui-field-label">Name</span>
            <input
              v-model="newA.name"
              class="ui-input"
              :disabled="isAdding"
              placeholder="Computer"
            />
          </label>
          <label class="ui-field">
            <span class="ui-field-label">Password</span>
            <input
              v-model="newA.password"
              class="ui-input"
              type="password"
              :disabled="isAdding"
              placeholder="alpine"
            />
          </label>
          <label class="ui-field">
            <span class="ui-field-label">Type</span>
            <select v-model="newA.type" class="ui-select" :disabled="isAdding">
              <option value="desktop">Desktop</option>
              <option value="terminal">Terminal</option>
            </select>
          </label>
          <label class="ui-field" v-if="newA.type === 'desktop'">
            <span class="ui-field-label">Resolution</span>
            <select v-model="newA.resolution" class="ui-select" :disabled="isAdding">
              <option value="1024x768">1024 × 768</option>
              <option value="1280x720">1280 × 720 (HD)</option>
              <option value="1280x800">1280 × 800</option>
              <option value="1366x768">1366 × 768</option>
              <option value="1920x1080">1920 × 1080 (Full HD)</option>
            </select>
          </label>
          <label class="ui-field">
            <span class="ui-field-label">Number of PCs (min 1, max 5)</span>
            <input
              v-model.number="newA.numberOfPCs"
              class="ui-input"
              type="number"
              :disabled="isAdding"
              placeholder="1"
              min="1"
              max="5"
              required
              @input="limitNumber"
            />
          </label>
        </div>
        <div class="ui-modal-footer">
          <button
            class="ui-pill-btn"
            :disabled="isAdding"
            @click="$emit('update:modelValue', false)"
          >
            Cancel
          </button>
          <button class="ui-pill-btn primary" :disabled="isAdding" @click="submit">
            {{ isAdding ? "Creating…" : "Connect" }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
// Modal form for creating one or more containers.
// Props: modelValue (Boolean v-model)
// Emits: update:modelValue
// Calls addContainersBatch() then registers agents in the store.

import { ref } from "vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useWorkspaceStore } from "../stores/useWorkspaceStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { addContainersBatch } from "../helpers/fleetApi.js";
import { getRandomWorkspaceName } from "../helpers/utils.js";

defineProps({ modelValue: Boolean });
const emit = defineEmits(["update:modelValue", "batch-start", "created:error"]);

const containerStore = useContainerStore();
const workspaceStore = useWorkspaceStore();
const toastStore = useToastStore();

const isAdding = ref(false);
const modalError = ref("");
const newA = ref({
  name: "",
  password: "alpine",
  type: "desktop",
  resolution: "1024x768",
  numberOfPCs: 1,
});

function limitNumber() {
  if (newA.value.numberOfPCs > 5) newA.value.numberOfPCs = 5;
  if (newA.value.numberOfPCs < 1) newA.value.numberOfPCs = 1;
}

async function submit() {
  isAdding.value = true;
  modalError.value = "";
  try {
    // Resolve workspace first (this is the only async step before closing)
    let wsId = workspaceStore.activeWorkspace?.id;
    if (!wsId) {
      const ws = await workspaceStore.createWorkspace(getRandomWorkspaceName());
      wsId = ws.id;
    }

    // Save batch params before resetting the form
    const batchName = newA.value.name || "Computer";
    const batchTotal = newA.value.numberOfPCs || 1;
    const batchType = newA.value.type;
    const batchPwd = newA.value.password;
    const batchRes = newA.value.resolution;
    const [width, height] = (batchType === "desktop" ? batchRes : "")
      .split("x")
      .map(Number);
    const host = window.location.hostname || "localhost";

    // Notify FleetView and close the modal immediately
    emit("batch-start", { total: batchTotal, name: batchName });
    emit("update:modelValue", false);
    newA.value = {
      name: "",
      password: "alpine",
      type: "desktop",
      resolution: "1024x768",
      numberOfPCs: 1,
    };

    // Fire-and-forget — continues running after the modal is gone
    addContainersBatch(
      null,
      {
        name: batchName,
        type: batchType,
        password: batchPwd,
        count: batchTotal,
        width: width || 1024,
        height: height || 768,
        workspaceId: wsId || null,
      },
      {
        onContainer: (item) => {
          containerStore.addContainer({
            id: item.uuid,
            name: item.name,
            hostname: host,
            port: item.port,
            termPort: item.termPort,
            password: item.password || batchPwd || "alpine",
            type: item.type || batchType || "desktop",
            containerId: item.dockerId,
            pending: item.pending ?? true,
            workspaceId: item.workspaceId || wsId || null,
          });
        },
      },
    ).catch((err) => {
      console.error("Batch creation error:", err);
      toastStore.update("creation-batch", {
        title: err.message || "Failed to create computer",
        type: "error",
        subtitle: null,
        duration: 5000,
      });
    });
  } catch (err) {
    // Only workspace resolution errors reach here; modal is still open at this point
    console.error("Error starting container(s):", err);
    modalError.value =
      err.message === "Failed to fetch"
        ? "Failed to connect to API server. Make sure vncAPI is running on port 3000."
        : err.message;
    emit("created:error", err.message);
  } finally {
    isAdding.value = false;
  }
}
</script>
