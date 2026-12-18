<!--
  ⌘K / Ctrl+K full-text documentation search command palette.
-->
<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="docs-search-backdrop"
      @click.self="$emit('close')"
    >
      <div
        class="docs-search-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Search documentation"
      >
        <div class="docs-search-input-row">
          <HugeiconsIcon :icon="Search01Icon" :size="16" />
          <input
            ref="inputEl"
            v-model="query"
            type="text"
            class="docs-search-input"
            placeholder="Search guides, CLI flags, API endpoints…"
            @keydown.down.prevent="moveSelection(1)"
            @keydown.up.prevent="moveSelection(-1)"
            @keydown.enter.prevent="selectActive"
            @keydown.esc.prevent="$emit('close')"
          />
          <button
            type="button"
            class="docs-search-esc"
            @click="$emit('close')"
          >
            ESC
          </button>
        </div>

        <div class="docs-search-results">
          <template v-if="results.length">
            <button
              v-for="(item, idx) in results"
              :key="item.page.slug"
              type="button"
              class="docs-search-item"
              :class="{ active: idx === selectedIdx }"
              @mouseenter="selectedIdx = idx"
              @click="choose(item.page.slug)"
            >
              <div class="docs-search-item-top">
                <span class="docs-search-item-title">{{ item.page.title }}</span>
                <span class="docs-search-item-crumb">
                  {{ item.page.tabLabel }} · {{ item.page.groupTitle }}
                </span>
              </div>
              <span v-if="item.snippet" class="docs-search-item-snip">
                {{ item.snippet }}
              </span>
            </button>
          </template>
          <div v-else class="docs-search-empty">
            No documentation matching "<strong>{{ query }}</strong>".
          </div>
        </div>

        <div class="docs-search-foot">
          <span>↑↓ Navigate · ↵ Open · Esc Close</span>
          <span>{{ results.length }} result{{ results.length === 1 ? "" : "s" }}</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { searchDocs } from "./docsEngine.js";

const props = defineProps({
  open: { type: Boolean, default: false },
});

const emit = defineEmits(["close", "select"]);

const inputEl = ref(null);
const query = ref("");
const selectedIdx = ref(0);

const results = computed(() => searchDocs(query.value));

watch(
  () => props.open,
  async (val) => {
    if (val) {
      query.value = "";
      selectedIdx.value = 0;
      await nextTick();
      inputEl.value?.focus();
    }
  },
);

watch(query, () => {
  selectedIdx.value = 0;
});

function moveSelection(delta) {
  if (!results.value.length) return;
  selectedIdx.value =
    (selectedIdx.value + delta + results.value.length) % results.value.length;
}

function selectActive() {
  const hit = results.value[selectedIdx.value];
  if (hit) choose(hit.page.slug);
}

function choose(slug) {
  emit("select", slug);
  emit("close");
}
</script>
