<template>
  <Transition name="modal-fade">
    <div
      v-if="modelValue"
      class="full-page-modal"
      @keydown.esc="close"
      tabindex="0"
      ref="modalContainer"
    >
      <!-- Top Right Close Button -->
      <button class="close-btn" @click="close" title="Close (Esc)">
        <HugeiconsIcon :icon="Cancel01Icon" :size="14" />
      </button>

      <!-- Main Split Layout -->
      <div class="modal-split">
        <!-- Left Panel: Workspace Form -->
        <div class="modal-left">
          <div class="form-container">
            <h2 class="modal-title">New workspace</h2>
            <p class="modal-subtitle">
              Create a workspace to organize your computers.
            </p>

            <div class="form-group">
              <label class="field-label">Icon</label>
              <div
                class="icon-upload-box"
                @click="triggerFileInput"
                title="Click to upload custom logo"
              >
                <img
                  v-if="wsIcon"
                  :src="wsIcon"
                  class="uploaded-icon-img"
                  alt="Workspace Logo"
                />
                <div v-else class="plus-icon-placeholder">+</div>
                <button
                  v-if="wsIcon"
                  class="remove-icon-btn"
                  @click.stop="removeIcon"
                  title="Remove image"
                >
                  <HugeiconsIcon :icon="Cancel01Icon" :size="14" />
                </button>
              </div>
              <input
                ref="fileInput"
                type="file"
                accept="image/*"
                class="hidden-file-input"
                @change="handleFileUpload"
              />
            </div>

            <div class="form-group mt-6">
              <label class="field-label">Name</label>
              <input
                v-model="wsName"
                type="text"
                class="name-input"
                :class="{ 'input-error': wsError }"
                placeholder="e.g. witty-lotus"
                @keydown.enter="submitWorkspace"
                @input="wsError = ''"
                ref="nameInputRef"
              />
              <p v-if="wsError" class="field-error">{{ wsError }}</p>
            </div>

            <button
              class="create-btn"
              :disabled="!wsName.trim()"
              @click="submitWorkspace"
            >
              Create workspace
            </button>
          </div>
        </div>

        <!-- Right Panel: Live Preview -->
        <div class="modal-right">
          <div class="preview-card-wrap">
            <div class="preview-avatar-box">
              <img
                v-if="wsIcon"
                :src="wsIcon"
                class="preview-img"
                alt="Logo Preview"
              />
              <span v-else class="preview-initial">{{ displayInitial }}</span>
            </div>
            <div class="preview-ws-name">
              {{ wsName.trim() || "witty-lotus" }}
            </div>
            <div class="preview-ws-subtitle">Workspace</div>
          </div>

          <!-- Bottom Right Chat Icon -->
          <button class="bottom-chat-btn" title="Chat">
            <HugeiconsIcon :icon="Message01Icon" :size="18" />
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
// Full-page modal for creating a new workspace with icon upload and live preview.
// Props: modelValue (Boolean v-model)
// Emits: update:modelValue, create({ name, icon })

import { ref, computed, watch, nextTick } from "vue";
import { getRandomWorkspaceName, readImageFile } from "../helpers/utils.js";
import { useWorkspaceStore } from "../stores/useWorkspaceStore.js";
import { HugeiconsIcon } from "@hugeicons/vue";
import { Cancel01Icon, Message01Icon } from "@hugeicons/core-free-icons";

const props = defineProps({ modelValue: { type: Boolean, default: false } });
const emit = defineEmits(["update:modelValue", "create"]);

const workspaceStore = useWorkspaceStore();
const wsName = ref("");
const wsIcon = ref(null);
const wsError = ref("");
const fileInput = ref(null);
const nameInputRef = ref(null);
const modalContainer = ref(null);

const displayInitial = computed(() => {
  const trimmed = wsName.value.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "W";
});

watch(
  () => props.modelValue,
  (isOpen) => {
    if (isOpen) {
      wsName.value = getRandomWorkspaceName();
      wsIcon.value = null;
      wsError.value = "";
      nextTick(() => {
        nameInputRef.value?.focus();
        modalContainer.value?.focus();
      });
    }
  },
);

function triggerFileInput() {
  fileInput.value?.click();
}

async function handleFileUpload(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    wsIcon.value = await readImageFile(file);
  } catch (err) {
    alert(err.message);
  }
}

function removeIcon() {
  wsIcon.value = null;
  if (fileInput.value) fileInput.value.value = "";
}

function close() {
  emit("update:modelValue", false);
}

function submitWorkspace() {
  const name = wsName.value.trim();
  if (!name) return;
  wsError.value = "";
  const duplicate = workspaceStore.workspaces.some(
    (w) => w.name.toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    wsError.value = `A workspace named "${name}" already exists.`;
    return;
  }
  emit("create", { name, icon: wsIcon.value });
  emit("update:modelValue", false);
}
</script>

<style src="../assets/css/CreateWorkspaceModal.css" scoped></style>
