<!--
  Modal dialog for provisioning a new Docker virtual network with driver
  selection and a live CLI command preview.
-->
<template>
  <Transition name="modal">
    <div
      v-if="modelValue"
      class="net-modal-backdrop"
      @click.self="close"
    >
      <div
        class="net-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Create Network"
      >
        <div class="net-modal-head">
          <div class="net-modal-head-copy">
            <div class="net-modal-ico">
              <HugeiconsIcon :icon="Router01Icon" :size="30" />
            </div>
            <div>
              <div class="net-modal-title">Create Virtual Network</div>
              <div class="net-modal-sub">
                Provision a private subnet for inter-computer traffic
              </div>
            </div>
          </div>
          <button
            type="button"
            class="ui-circle-btn sm"
            aria-label="Close"
            @click="close"
          >
            <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
          </button>
        </div>

        <div class="net-modal-field">
          <label for="new-net-name">Network Name</label>
          <input
            id="new-net-name"
            ref="nameInput"
            v-model="name"
            class="net-modal-input"
            :class="{ error: !!error }"
            placeholder="e.g. agent-mesh, sandbox-isolated"
            @keydown.enter="onSubmit"
            @input="emit('clear-error')"
          />
        </div>

        <div class="net-modal-field">
          <label>Driver</label>
          <div class="net-driver-grid">
            <button
              v-for="drv in DRIVER_OPTIONS"
              :key="drv.id"
              type="button"
              class="net-driver-opt"
              :class="{ active: driver === drv.id }"
              @click="driver = drv.id"
            >
              <span class="drv-name">{{ drv.label }}</span>
              <span class="drv-desc">{{ drv.desc }}</span>
            </button>
          </div>
        </div>

        <div class="net-modal-preview">
          <HugeiconsIcon :icon="CommandLineIcon" :size="12" />
          <code>
            docker network create --driver {{ driver }}
            {{ name.trim() || "&lt;name&gt;" }}
          </code>
        </div>

        <p v-if="error" class="net-modal-error">{{ error }}</p>

        <div class="net-modal-actions">
          <button type="button" class="ui-pill-btn" @click="close">
            Cancel
          </button>
          <button
            type="button"
            class="ui-pill-btn primary"
            :disabled="!name.trim() || loading"
            @click="onSubmit"
          >
            {{ loading ? "Creating…" : "Create Network" }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
import { nextTick, ref, watch } from "vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Cancel01Icon,
  CommandLineIcon,
  Router01Icon,
} from "@hugeicons/core-free-icons";

const DRIVER_OPTIONS = [
  { id: "bridge", label: "bridge", desc: "Isolated local subnet" },
  { id: "overlay", label: "overlay", desc: "Multi-host cluster" },
  { id: "macvlan", label: "macvlan", desc: "Direct LAN MAC" },
];

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  error: { type: String, default: "" },
});

const emit = defineEmits(["update:modelValue", "submit", "clear-error"]);

const name = ref("");
const driver = ref("bridge");
const nameInput = ref(null);

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      name.value = "";
      driver.value = "bridge";
      nextTick(() => nameInput.value?.focus());
    }
  },
);

function close() {
  emit("update:modelValue", false);
  emit("clear-error");
}

function onSubmit() {
  emit("submit", { name: name.value.trim(), driver: driver.value });
}
</script>

<style scoped>
.net-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  z-index: 100;
}

.net-modal {
  position: relative;
  width: 100%;
  max-width: 444px;
  background: #111113;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  padding: 20px 22px;
  box-shadow:
    0 28px 70px rgba(0, 0, 0, 0.75),
    0 0 0 1px rgba(255, 255, 255, 0.03) inset;
  display: flex;
  flex-direction: column;
  gap: 15px;
}

.net-modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.net-modal-head-copy {
  display: flex;
  align-items: center;
  gap: 11px;
}

.net-modal-ico {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.045);
  color: #a1a1aa;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.net-modal-title {
  font-size: 1.15em;
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

.net-modal-sub {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
  margin-top: 2px;
}

.net-modal-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.net-modal-field label {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: 500;
  color: var(--text-body);
}

.net-modal-input {
  background: #09090b;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 10px;
  color: var(--text-heading);
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-family: inherit;
  padding: 9px 12px;
  width: 100%;
  box-sizing: border-box;
  transition: border-color 0.15s ease;
}

.net-modal-input:focus {
  outline: none;
  border-color: rgba(255, 255, 255, 0.28);
}

.net-modal-input.error {
  border-color: rgba(239, 68, 68, 0.7);
}

.net-driver-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.net-driver-opt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 10px;
  border-radius: 10px;
  background: #09090b;
  border: 1px solid rgba(255, 255, 255, 0.08);
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.net-driver-opt:hover {
  border-color: rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.03);
}

.net-driver-opt.active {
  border-color: rgba(255, 255, 255, 0.32);
  background: rgba(255, 255, 255, 0.08);
}

.drv-name {
  font-family: var(--font-ui);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-heading);
}

.drv-desc {
  font-size: 10.5px;
  color: #a1a1aa;
  line-height: 1.3;
}

.net-modal-preview {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 9px 11px;
  border-radius: 10px;
  background: #09090b;
  border: 1px solid rgba(255, 255, 255, 0.07);
  color: #71717a;
}

.net-modal-preview code {
  font-family: var(--font-ui);
  font-size: 11px;
  color: #a1a1aa;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.net-modal-error {
  margin: 0;
  font-size: 12px;
  color: #fca5a5;
}

.net-modal-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  padding-top: 4px;
}
</style>
