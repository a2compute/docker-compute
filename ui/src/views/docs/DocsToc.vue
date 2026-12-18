<!--
  Right sticky "On this page" Table of Contents with active heading spy
  and quick Markdown/LLM copy shortcuts.
-->
<template>
  <aside class="docs-toc" aria-label="On this page">
    <template v-if="items.length">
      <div class="docs-toc-head">On this page</div>
      <nav class="docs-toc-list">
        <a
          v-for="heading in items"
          :key="heading.id"
          :href="'#' + heading.id"
          class="docs-toc-link"
          :class="{
            'level-3': heading.level === 3,
            active: heading.id === activeId,
          }"
          @click.prevent="scrollToHeading(heading.id)"
        >
          {{ heading.text }}
        </a>
      </nav>
    </template>

    <div class="docs-toc-tools">
      <button
        type="button"
        class="docs-toc-tool-btn"
        @click="$emit('copyMarkdown')"
      >
        <HugeiconsIcon :icon="copiedMarkdown ? Tick01Icon : Copy01Icon" :size="13" />
        <span>{{ copiedMarkdown ? "Copied Markdown!" : "Copy page as Markdown" }}</span>
      </button>

      <button
        type="button"
        class="docs-toc-tool-btn"
        @click="$emit('copyLlms')"
      >
        <HugeiconsIcon :icon="copiedLlms ? Tick01Icon : SparklesIcon" :size="13" />
        <span>{{ copiedLlms ? "Copied llms-full.txt!" : "Copy all docs for LLM" }}</span>
      </button>
    </div>
  </aside>
</template>

<script setup>
import { HugeiconsIcon } from "@hugeicons/vue";
import { Copy01Icon, SparklesIcon, Tick01Icon } from "@hugeicons/core-free-icons";

defineProps({
  items: { type: Array, default: () => [] },
  activeId: { type: String, default: "" },
  copiedMarkdown: { type: Boolean, default: false },
  copiedLlms: { type: Boolean, default: false },
});

defineEmits(["copyMarkdown", "copyLlms"]);

function scrollToHeading(id) {
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
  }
}
</script>
