<!--
  Main Documentation Portal View (`/docs` & `/docs/:slug+`).
  Full-viewport-width edge-to-edge layout inspired by docs.orgo.ai (Mintlify):
    - Left edge: full-height pinned navigation rail with brand + Ctrl+K search
    - Right workspace: full-width sticky tabbar header + spacious centered article + far-right TOC
  Driven by `ui/src/content/docs/manifest.json` + `.md` files via `docsEngine.js`.
-->
<template>
  <div class="docs-shell">
    <!-- Mobile drawer backdrop -->
    <div
      v-if="mobileMenuOpen"
      class="docs-mobile-drawer-backdrop"
      @click="mobileMenuOpen = false"
    />

    <!-- Full-Height Left Rail (anchored to viewport left edge) -->
    <DocsSidebar
      :site-name="manifest.site?.name || 'A2Compute'"
      :groups="activeTab?.groups || []"
      :active-slug="currentPage?.slug || ''"
      :mobile-open="mobileMenuOpen"
      @select="navigateToSlug"
      @copy-llms="copyLlms"
      @open-search="openSearchFromSidebar"
      @close-mobile="mobileMenuOpen = false"
    />

    <!-- Full-Width Right Workspace (Header + Main Article + Far-Right TOC) -->
    <div class="docs-workspace">
      <!-- Single-Tier Sticky Navigation Header with Section Tabs -->
      <header class="docs-header">
        <div class="docs-topbar">
          <div class="docs-topbar-left">
            <button
              type="button"
              class="docs-mobile-menu-btn"
              aria-label="Toggle documentation menu"
              @click="mobileMenuOpen = !mobileMenuOpen"
            >
              <HugeiconsIcon :icon="mobileMenuOpen ? Cancel01Icon : Menu01Icon" :size="16" />
            </button>

            <button
              type="button"
              class="docs-brand docs-mobile-brand"
              @click="router.push('/')"
            >
              <img :src="a2Logo" alt="A2Compute" class="docs-brand-logo" />
              <span>{{ manifest.site?.name || "A2Compute" }}</span>
            </button>

            <!-- Horizontal Section Tabs (Documentation | CLI Reference | API Reference | Design approach) -->
            <nav class="docs-tabbar" aria-label="Documentation sections">
              <button
                v-for="tab in manifest.tabs"
                :key="tab.id"
                type="button"
                class="docs-tab-link"
                :class="{ active: tab.id === activeTabId }"
                @click="switchTab(tab.id)"
              >
                <HugeiconsIcon :icon="tabIcon(tab.id)" :size="14" />
                <span>{{ tab.label }}</span>
              </button>
            </nav>
          </div>

          <div class="docs-topbar-right">
            <button
              type="button"
              class="docs-mobile-search-btn"
              aria-label="Search documentation"
              @click="searchOpen = true"
            >
              <HugeiconsIcon :icon="Search01Icon" :size="15" />
            </button>

            <button
              type="button"
              class="docs-llm-btn"
              title="Copy entire documentation as Markdown for LLMs (llms-full.txt)"
              @click="copyLlms"
            >
              <HugeiconsIcon :icon="copiedLlms ? Tick01Icon : SparklesIcon" :size="13" />
              <span>{{ copiedLlms ? "Copied!" : "Copy for LLM" }}</span>
            </button>

            <button
              v-if="authStore.authenticated"
              type="button"
              class="docs-signin-btn"
              @click="router.push('/profile')"
            >
              {{ authStore.hasAccount ? "@" + authStore.username : authStore.principalName }}
            </button>
            <button
              v-else
              type="button"
              class="docs-signin-btn"
              @click="router.push('/login')"
            >
              Sign in
            </button>

            <button
              type="button"
              class="docs-dash-cta"
              @click="router.push('/dashboard')"
            >
              <span>Dashboard</span>
              <HugeiconsIcon :icon="ArrowRight01Icon" :size="13" />
            </button>
          </div>
        </div>
      </header>

      <!-- Wide 2-Column Content Area (Centered Article + Far-Right Sticky TOC) -->
      <div class="docs-body">
        <main
          class="docs-main"
          :class="{ wide: activeTabId === 'design-approach' }"
        >
        <template v-if="currentPage">
          <div class="docs-article-head">
            <div class="docs-eyebrow-row">
              <span class="docs-eyebrow">{{ currentPage.groupTitle }}</span>
              <button
                type="button"
                class="docs-copy-page-btn"
                @click="copyPageMarkdown"
              >
                <HugeiconsIcon :icon="copiedMarkdown ? Tick01Icon : Copy01Icon" :size="13" />
                <span>{{ copiedMarkdown ? "Copied Markdown" : "Copy Markdown" }}</span>
              </button>
            </div>

            <h1 class="docs-article-title">{{ currentPage.title }}</h1>
            <p v-if="currentPage.description" class="docs-article-desc">
              {{ currentPage.description }}
            </p>
          </div>

          <DocsMarkdown
            :html="currentPage.html"
            :segments="currentPage.segments"
          />

          <!-- Was this page helpful? -->
          <div class="docs-feedback-bar">
            <span class="docs-feedback-label">
              {{ feedbackChoice ? "Thanks for the feedback!" : "Was this page helpful?" }}
            </span>
            <div class="docs-feedback-actions">
              <button
                type="button"
                class="docs-feedback-btn"
                :class="{ selected: feedbackChoice === 'yes' }"
                @click="feedbackChoice = 'yes'"
              >
                <HugeiconsIcon :icon="ThumbsUpIcon" :size="13" />
                <span>Yes</span>
              </button>
              <button
                type="button"
                class="docs-feedback-btn"
                :class="{ selected: feedbackChoice === 'no' }"
                @click="feedbackChoice = 'no'"
              >
                <HugeiconsIcon :icon="ThumbsDownIcon" :size="13" />
                <span>No</span>
              </button>
            </div>
          </div>

          <!-- Previous / Next Navigation -->
          <div v-if="prevNext.prev || prevNext.next" class="docs-pager">
            <button
              v-if="prevNext.prev"
              type="button"
              class="docs-pager-card"
              @click="navigateToSlug(prevNext.prev.slug)"
            >
              <span class="docs-pager-dir">
                <HugeiconsIcon :icon="ArrowLeft01Icon" :size="13" />
                <span>Previous</span>
              </span>
              <span class="docs-pager-title">{{ prevNext.prev.title }}</span>
            </button>
            <div v-else />

            <button
              v-if="prevNext.next"
              type="button"
              class="docs-pager-card next"
              @click="navigateToSlug(prevNext.next.slug)"
            >
              <span class="docs-pager-dir">
                <span>Next</span>
                <HugeiconsIcon :icon="ArrowRight01Icon" :size="13" />
              </span>
              <span class="docs-pager-title">{{ prevNext.next.title }}</span>
            </button>
          </div>
        </template>

        <div v-else class="docs-not-found">
          <h1>Page not found</h1>
          <p>
            No documentation page matches <code>/docs/{{ currentSlug }}</code>.
          </p>
          <button
            type="button"
            class="docs-dash-cta"
            @click="navigateToSlug(defaultSlug)"
          >
            Back to Introduction
          </button>
        </div>
      </main>

      <DocsToc
        v-if="currentPage"
        :items="currentPage.toc"
        :active-id="activeHeadingId"
        :copied-markdown="copiedMarkdown"
        :copied-llms="copiedLlms"
        @copy-markdown="copyPageMarkdown"
        @copy-llms="copyLlms"
      />
      </div>
    </div>

    <!-- ⌘K Search Palette -->
    <DocsSearchModal
      :open="searchOpen"
      @close="searchOpen = false"
      @select="navigateToSlug"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  BookOpen01Icon,
  Cancel01Icon,
  CodeIcon,
  CommandLineIcon,
  Copy01Icon,
  Layers01Icon,
  Menu01Icon,
  Search01Icon,
  SparklesIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  Tick01Icon,
} from "@hugeicons/core-free-icons";
import a2Logo from "../../assets/images/logo.png";
import { useAuthStore } from "../../stores/useAuthStore.js";
import DocsSidebar from "./DocsSidebar.vue";
import DocsToc from "./DocsToc.vue";
import DocsMarkdown from "./DocsMarkdown.vue";
import DocsSearchModal from "./DocsSearchModal.vue";
import {
  buildLlmsFullText,
  getDefaultSlug,
  getDocPage,
  getDocsManifest,
  getPrevNextPages,
  getTabFirstSlug,
} from "./docsEngine.js";
import "./docs.css";

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const manifest = getDocsManifest();
const defaultSlug = getDefaultSlug();

const searchOpen = ref(false);
const mobileMenuOpen = ref(false);
const activeHeadingId = ref("");
const copiedMarkdown = ref(false);
const copiedLlms = ref(false);
const feedbackChoice = ref("");

const currentSlug = computed(() => {
  const param = route.params.slug;
  if (Array.isArray(param)) return param.join("/");
  return String(param || defaultSlug);
});

const currentPage = computed(() => getDocPage(currentSlug.value));

const activeTabId = computed(
  () => currentPage.value?.tabId || manifest.tabs?.[0]?.id || "documentation",
);

const activeTab = computed(
  () => manifest.tabs?.find((t) => t.id === activeTabId.value) || manifest.tabs?.[0],
);

const prevNext = computed(() => getPrevNextPages(currentSlug.value));

function tabIcon(id) {
  if (id === "cli") return CommandLineIcon;
  if (id === "api") return CodeIcon;
  if (id === "design-approach") return Layers01Icon;
  return BookOpen01Icon;
}

function switchTab(tabId) {
  const targetSlug = getTabFirstSlug(tabId);
  navigateToSlug(targetSlug);
}

function navigateToSlug(slug) {
  mobileMenuOpen.value = false;
  router.push(`/docs/${slug}`);
}

function openSearchFromSidebar() {
  mobileMenuOpen.value = false;
  searchOpen.value = true;
}

async function copyPageMarkdown() {
  if (!currentPage.value) return;
  const text = `# ${currentPage.value.title}\n\n${currentPage.value.description ? `> ${currentPage.value.description}\n\n` : ""}${currentPage.value.rawMarkdown}`;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    /* ignore */
  }
  copiedMarkdown.value = true;
  setTimeout(() => {
    copiedMarkdown.value = false;
  }, 1800);
}

async function copyLlms() {
  try {
    await navigator.clipboard.writeText(buildLlmsFullText());
  } catch {
    /* ignore */
  }
  copiedLlms.value = true;
  setTimeout(() => {
    copiedLlms.value = false;
  }, 1800);
}

// --- Scroll spy for Right TOC ---

let observer = null;

function bindTocObserver() {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  const headings = currentPage.value?.toc || [];
  activeHeadingId.value = headings[0]?.id || "";
  if (!headings.length || typeof IntersectionObserver === "undefined") return;

  observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]?.target?.id) {
        activeHeadingId.value = visible[0].target.id;
      }
    },
    { rootMargin: "-72px 0px -68% 0px", threshold: 0 },
  );

  for (const h of headings) {
    const el = document.getElementById(h.id);
    if (el) observer.observe(el);
  }
}

watch(
  currentSlug,
  async () => {
    feedbackChoice.value = "";
    window.scrollTo({ top: 0, behavior: "instant" });
    await nextTick();
    bindTocObserver();
  },
  { immediate: false },
);

// --- Global ⌘K / Ctrl+K shortcut ---

function onGlobalKeydown(e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    searchOpen.value = !searchOpen.value;
  }
}

onMounted(async () => {
  window.addEventListener("keydown", onGlobalKeydown);
  await nextTick();
  bindTocObserver();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onGlobalKeydown);
  if (observer) observer.disconnect();
});
</script>
