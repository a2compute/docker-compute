<!--
  Interactive Markdown article renderer.
  Handles delegated click events for:
    - Code & endpoint copy buttons
    - Tabbed multi-language code groups (`:::tabs`)
    - Internal SPA route links (`data-doc-link`)
  And mounts interactive Vue schematic / workflow widgets declared via `:::widget{name="..."}`.
-->
<template>
  <div ref="rootEl" class="docs-prose" @click="handleClick">
    <template v-if="segments && segments.length">
      <template v-for="(seg, idx) in segments" :key="idx">
        <div
          v-if="seg.type === 'html'"
          class="docs-prose-segment"
          v-html="seg.html"
        />
        <div
          v-else-if="seg.type === 'widget' && widgetRegistry[seg.name]"
          class="doc-widget-wrap"
        >
          <component :is="widgetRegistry[seg.name]" v-bind="seg.props" />
        </div>
      </template>
    </template>
    <div v-else class="docs-prose-segment" v-html="html" />
  </div>
</template>

<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import SystemArchitectureSchematic from "./widgets/SystemArchitectureSchematic.vue";
import ContainerTopologySchematic from "./widgets/ContainerTopologySchematic.vue";
import InteractiveWorkflowSimulator from "./widgets/InteractiveWorkflowSimulator.vue";
import SecurityRbacExplorer from "./widgets/SecurityRbacExplorer.vue";
import LifecycleStateMachine from "./widgets/LifecycleStateMachine.vue";

defineProps({
  html: { type: String, default: "" },
  segments: { type: Array, default: () => [] },
});

const widgetRegistry = {
  "system-schematic": SystemArchitectureSchematic,
  "container-topology": ContainerTopologySchematic,
  "workflow-simulator": InteractiveWorkflowSimulator,
  "security-rbac": SecurityRbacExplorer,
  "lifecycle-machine": LifecycleStateMachine,
};

const router = useRouter();
const rootEl = ref(null);

async function handleClick(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;

  // 1. Copy code / endpoint path button
  const copyBtn = target.closest("[data-copy-code]");
  if (copyBtn) {
    event.preventDefault();
    const raw = decodeURIComponent(copyBtn.getAttribute("data-copy-code") || "");
    try {
      await navigator.clipboard.writeText(raw);
    } catch {
      /* ignore clipboard denial */
    }
    const label = copyBtn.querySelector(".doc-copy-label");
    copyBtn.classList.add("copied");
    if (label) label.textContent = "Copied!";
    setTimeout(() => {
      copyBtn.classList.remove("copied");
      if (label) label.textContent = "Copy";
    }, 1800);
    return;
  }

  // 2. Interactive `:::tabs` switching
  const tabBtn = target.closest("[data-tab-group][data-tab-idx]");
  if (tabBtn && rootEl.value) {
    event.preventDefault();
    const group = tabBtn.getAttribute("data-tab-group");
    const idx = tabBtn.getAttribute("data-tab-idx");
    const tabRoot = rootEl.value.querySelector(`[data-tab-root="${group}"]`);
    if (tabRoot) {
      tabRoot.querySelectorAll(`[data-tab-group="${group}"][data-tab-idx]`).forEach((btn) => {
        btn.classList.toggle("active", btn.getAttribute("data-tab-idx") === idx);
      });
      tabRoot.querySelectorAll(`[data-tab-group="${group}"][data-tab-panel]`).forEach((panel) => {
        panel.classList.toggle("active", panel.getAttribute("data-tab-panel") === idx);
      });
    }
    return;
  }

  // 3. Internal SPA links
  const docLink = target.closest("a[data-doc-link]");
  if (docLink) {
    const href = docLink.getAttribute("data-doc-link") || "";
    if (href.startsWith("#")) {
      event.preventDefault();
      const el = document.getElementById(href.slice(1));
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (href.startsWith("/")) {
      event.preventDefault();
      router.push(href);
    }
  }
}
</script>
