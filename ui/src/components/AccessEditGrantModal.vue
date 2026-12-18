<!--
  Modal dialog for updating an existing IAM grant's role preset or custom
  permission scopes on a computer.
-->
<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="acc-modal-backdrop"
      @click.self="close"
    >
      <div
        class="acc-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Edit Privileges"
      >
        <div class="acc-modal-head">
          <div class="acc-modal-head-copy">
            <div class="acc-modal-ico">
              <HugeiconsIcon :icon="Shield01Icon" :size="16" />
            </div>
            <div>
              <div class="acc-modal-title">Edit Privileges</div>
              <div class="acc-modal-sub">
                Update role and scopes for {{ form.name }}
              </div>
            </div>
          </div>
          <button
            type="button"
            class="ui-circle-btn sm"
            @click="close"
            aria-label="Close"
          >
            <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
          </button>
        </div>

        <form class="acc-modal-body" @submit.prevent="emit('submit')">
          <div class="acc-field">
            <label>Role &amp; Privileges</label>
            <div class="acc-role-grid">
              <button
                v-for="r in roleOptions"
                :key="r.id"
                type="button"
                class="acc-role-card"
                :class="{ active: form.role === r.id }"
                @click="emit('update:role', r.id)"
              >
                <span class="acc-role-name">{{ r.label }}</span>
                <span class="acc-role-desc">{{ r.desc }}</span>
              </button>
            </div>
          </div>

          <div v-if="form.role === 'custom'" class="acc-perms-grid">
            <label
              v-for="perm in availablePermissions"
              :key="perm"
              class="acc-perm-chk"
              :class="{ checked: form.permissions.includes(perm) }"
            >
              <input
                type="checkbox"
                :value="perm"
                :checked="form.permissions.includes(perm)"
                @change="togglePermission(perm, $event.target.checked)"
              />
              <span>{{ perm }}</span>
            </label>
          </div>
          <div
            v-else-if="(rolesMap[form.role] || []).length"
            class="acc-role-preview"
          >
            <span
              v-for="perm in rolesMap[form.role] || []"
              :key="perm"
              class="acc-perm-chip"
            >
              {{ perm }}
            </span>
          </div>

          <div v-if="error" class="acc-inline-err">{{ error }}</div>

          <div class="acc-modal-foot">
            <button type="button" class="ui-pill-btn" @click="close">
              Cancel
            </button>
            <button
              type="submit"
              class="ui-pill-btn primary"
              :disabled="submitting"
            >
              {{ submitting ? "Saving…" : "Save Changes" }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { HugeiconsIcon } from "@hugeicons/vue";
import { Cancel01Icon, Shield01Icon } from "@hugeicons/core-free-icons";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  form: { type: Object, required: true },
  roleOptions: { type: Array, required: true },
  rolesMap: { type: Object, required: true },
  availablePermissions: { type: Array, required: true },
  error: { type: String, default: "" },
  submitting: { type: Boolean, default: false },
});

const emit = defineEmits([
  "update:modelValue",
  "update:role",
  "update:permissions",
  "submit",
]);

function togglePermission(perm, checked) {
  const next = checked
    ? Array.from(new Set([...props.form.permissions, perm]))
    : props.form.permissions.filter((p) => p !== perm);
  emit("update:permissions", next);
}

function close() {
  emit("update:modelValue", false);
}
</script>
