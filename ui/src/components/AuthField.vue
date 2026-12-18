<!--
  Reusable labeled form field with optional password visibility toggle,
  textarea mode, and inline validation hint.
-->
<template>
  <div class="auth-field">
    <label v-if="label" :for="inputId" class="auth-field-label">
      <span>{{ label }}</span>
      <span v-if="hint" class="auth-field-hint">{{ hint }}</span>
    </label>

    <div class="auth-field-control">
      <textarea
        v-if="multiline"
        :id="inputId"
        :value="modelValue"
        :placeholder="placeholder"
        :rows="rows"
        :required="required"
        :disabled="disabled"
        :readonly="readonly"
        class="auth-input auth-textarea"
        @input="$emit('update:modelValue', $event.target.value)"
      />
      <input
        v-else
        :id="inputId"
        :type="effectiveType"
        :value="modelValue"
        :placeholder="placeholder"
        :required="required"
        :disabled="disabled"
        :readonly="readonly"
        :autocomplete="autocomplete"
        class="auth-input"
        @input="$emit('update:modelValue', $event.target.value)"
      />
      <button
        v-if="type === 'password' && !multiline"
        type="button"
        class="auth-reveal-btn"
        @click="revealed = !revealed"
        :title="revealed ? 'Hide password' : 'Show password'"
      >
        {{ revealed ? "Hide" : "Show" }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";

const props = defineProps({
  modelValue: { type: String, default: "" },
  label: { type: String, default: "" },
  hint: { type: String, default: "" },
  type: { type: String, default: "text" },
  placeholder: { type: String, default: "" },
  required: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  readonly: { type: Boolean, default: false },
  multiline: { type: Boolean, default: false },
  rows: { type: Number, default: 3 },
  autocomplete: { type: String, default: "off" },
});

defineEmits(["update:modelValue"]);

const revealed = ref(false);
const inputId = `af-${Math.random().toString(36).slice(2, 9)}`;
const effectiveType = computed(() =>
  props.type === "password" && revealed.value ? "text" : props.type,
);
</script>

<style scoped>
.auth-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-family: var(--font-sans);
}

.auth-field-label {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: 500;
  color: var(--text-body);
}

.auth-field-hint {
  font-size: 11px;
  font-weight: 400;
  color: var(--muted);
}

.auth-field-control {
  position: relative;
  display: flex;
  align-items: center;
}

.auth-input {
  width: 100%;
  background: var(--bg-inset);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 12px;
  color: var(--text-heading);
  font-family: inherit;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  outline: none;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    background-color 0.15s ease;
}

.auth-input::placeholder {
  color: var(--text-faint);
}

.auth-input:hover:not(:disabled):not([readonly]) {
  border-color: var(--border2);
}

.auth-input:focus {
  border-color: var(--primary);
  background: var(--bg-chrome);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.15);
}

.auth-input[type="password"],
.auth-field-control:has(.auth-reveal-btn) .auth-input {
  padding-right: 54px;
}

.auth-input[readonly],
.auth-input:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.auth-textarea {
  resize: vertical;
  min-height: 70px;
}

.auth-reveal-btn {
  position: absolute;
  right: 7px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 5px;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  padding: 3px 8px;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.auth-reveal-btn:hover {
  color: var(--text);
  border-color: var(--border2);
  background: var(--surface-hover);
}
</style>
