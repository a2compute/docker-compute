<!--
  Full-height left navigation rail for `/docs` (edge-to-edge docs.orgo.ai layout).
  Houses brand header, ⌘K / Ctrl+K search trigger, dynamic sidebar groups,
  and bottom utility links.
-->
<template>
  <aside class="docs-sidebar" :class="{ 'mobile-open': mobileOpen }">
    <!-- Sidebar Brand Header -->
    <div class="docs-sidebar-top">
      <button
        type="button"
        class="docs-brand"
        @click="router.push('/')"
      >
        <img :src="a2Logo" alt="A2Compute" class="docs-brand-logo" />
        <span>{{ siteName }}</span>
        <span class="docs-brand-pill">Docs</span>
      </button>

      <button
        type="button"
        class="docs-sidebar-close-btn"
        aria-label="Close navigation menu"
        @click="$emit('closeMobile')"
      >
        <HugeiconsIcon :icon="Cancel01Icon" :size="15" />
      </button>
    </div>

    <!-- Search Trigger (inside left rail like docs.orgo.ai) -->
    <div class="docs-sidebar-search-wrap">
      <button
        type="button"
        class="docs-search-trigger"
        @click="$emit('openSearch')"
      >
        <span class="docs-search-left">
          <HugeiconsIcon :icon="Search01Icon" :size="14" />
          <span>Search…</span>
        </span>
        <span class="docs-search-kbd">Ctrl K</span>
      </button>
    </div>

    <!-- Scrollable Navigation Groups -->
    <div class="docs-sidebar-scroll">
      <div
        v-for="group in groups"
        :key="group.title"
        class="docs-sidebar-group"
      >
        <div class="docs-sidebar-group-title">{{ group.title }}</div>

        <div class="docs-sidebar-items">
          <button
            v-for="item in group.pages"
            :key="item.slug"
            type="button"
            class="docs-sidebar-item"
            :class="{ active: item.slug === activeSlug }"
            @click="$emit('select', item.slug)"
          >
            <span class="docs-sidebar-item-left">
              <span
                v-if="item.method"
                class="doc-method"
                :class="'doc-method-' + item.method.toLowerCase()"
              >
                {{ item.method }}
              </span>
              <span>{{ item.title }}</span>
            </span>
            <span v-if="item.badge" class="docs-sidebar-badge">{{ item.badge }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Pinned Sidebar Footer -->
    <div class="docs-sidebar-footer">
      <button
        type="button"
        class="docs-sidebar-foot-link"
        @click="$emit('copyLlms')"
      >
        <span>llms-full.txt</span>
        <HugeiconsIcon :icon="SparklesIcon" :size="13" />
      </button>
      <button
        type="button"
        class="docs-sidebar-foot-link"
        @click="router.push('/')"
      >
        <span>Home</span>
        <HugeiconsIcon :icon="ArrowRight01Icon" :size="13" />
      </button>
      <button
        type="button"
        class="docs-sidebar-foot-link"
        @click="router.push('/dashboard')"
      >
        <span>Developer Dashboard</span>
        <HugeiconsIcon :icon="ArrowRight01Icon" :size="13" />
      </button>
    </div>
  </aside>
</template>

<script setup>
import { useRouter } from "vue-router";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  ArrowRight01Icon,
  Cancel01Icon,
  Search01Icon,
  SparklesIcon,
} from "@hugeicons/core-free-icons";
import a2Logo from "../../assets/images/logo.png";

defineProps({
  siteName: { type: String, default: "A2Compute" },
  groups: { type: Array, default: () => [] },
  activeSlug: { type: String, default: "" },
  mobileOpen: { type: Boolean, default: false },
});

defineEmits(["select", "copyLlms", "openSearch", "closeMobile"]);

const router = useRouter();
</script>
