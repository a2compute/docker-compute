<template>
  <header class="ui-header">
    <div class="ui-header-left">
      <button
        v-if="showBack"
        class="ui-circle-btn"
        @click="handleBack"
        :title="backTitle"
        :aria-label="backTitle"
      >
        <HugeiconsIcon :icon="ArrowLeft01Icon" :size="15" />
      </button>

      <nav class="ui-breadcrumb" aria-label="Breadcrumb">
        <template v-for="(crumb, idx) in crumbs" :key="idx">
          <template v-if="idx < crumbs.length - 1">
            <button
              v-if="crumb.to"
              class="ui-crumb-link"
              @click="router.push(crumb.to)"
              :title="crumb.label"
            >
              {{ crumb.label }}
            </button>
            <span v-else class="ui-crumb-link" style="cursor: default">
              {{ crumb.label }}
            </span>

            <svg
              class="ui-crumb-sep"
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </template>

          <div v-else class="ui-crumb-current">
            <span v-if="crumb.icon || $slots.icon" class="ui-crumb-icon">
              <slot name="icon">
                <HugeiconsIcon :icon="crumb.icon" :size="13" />
              </slot>
            </span>
            <span class="ui-page-title">{{ crumb.label }}</span>
          </div>
        </template>

        <span
          v-if="count !== null && count !== undefined"
          class="ui-count-pill"
        >
          {{ count }}
        </span>

        <span
          v-if="status"
          class="ui-status-pill"
          :class="statusTone"
        >
          <span class="ui-status-dot" />
          {{ status }}
        </span>

        <slot name="after-title" />
      </nav>
    </div>

    <div class="ui-header-right">
      <slot name="actions" />
      <template v-if="showBell">
        <span v-if="$slots.actions" class="ui-header-divider" />
        <NotificationBell />
      </template>
    </div>
  </header>
</template>

<script setup>
import { useRouter } from "vue-router";
import { HugeiconsIcon } from "@hugeicons/vue";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import NotificationBell from "./NotificationBell.vue";

const props = defineProps({
  backTo: { type: String, default: "" },
  backTitle: { type: String, default: "Back" },
  showBack: { type: Boolean, default: true },
  crumbs: {
    type: Array,
    required: true,
    // [{ label: string, to?: string, icon?: Object }]
  },
  count: { type: [Number, String], default: null },
  status: { type: String, default: "" },
  statusTone: { type: String, default: "muted" },
  showBell: { type: Boolean, default: true },
});

const emit = defineEmits(["back"]);
const router = useRouter();

function handleBack() {
  if (props.backTo) {
    router.push(props.backTo);
  } else {
    emit("back");
  }
}
</script>
