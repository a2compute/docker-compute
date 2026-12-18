<template>
  <div class="mg-root" @click="onWrapClick">
    <VueFlow
      :nodes="computedFlowNodes"
      :edges="computedFlowEdges"
      :node-types="nodeTypes"
      :min-zoom="0.15"
      :max-zoom="3"
      fit-view-on-init
      :nodes-draggable="true"
      :elements-selectable="false"
      :connect-on-click="false"
      :pan-on-scroll="true"
      @nodeClick="onNodeClick"
      @paneClick="selectedNodeId = null"
    />

    <Transition name="cmdbar-slide">
      <div class="mg-cmd-bar" v-if="commandBarData">
        <div class="mg-cmd-header">
          <span class="mg-cmd-title">
            Paths to <strong>{{ commandBarData.nodeLabel }}</strong>
          </span>
          <button class="mg-cmd-close" @click="selectedNodeId = null">✕</button>
        </div>
        <div class="mg-cmd-empty" v-if="!commandBarData.commands.length">
          No upstream path — this is a root node.
        </div>
        <div class="mg-cmd-list" v-else>
          <div
            v-for="cmd in commandBarData.commands"
            :key="cmd.command"
            class="mg-cmd-item"
          >
            <span class="mg-cmd-agent" v-if="cmd.agent">{{ cmd.agent }}</span>
            <code class="mg-cmd-text">{{ cmd.command }}</code>
            <button
              class="mg-cmd-copy"
              @click="copyCommand(cmd.command)"
              :title="copiedCmd === cmd.command ? 'Copied!' : 'Copy command'"
            >{{ copiedCmd === cmd.command ? "✓" : "⎘" }}</button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { ref, computed, defineComponent, h, markRaw } from "vue";
import { VueFlow, Handle, Position } from "@vue-flow/core";
import dagre from "@dagrejs/dagre";
import "@vue-flow/core/dist/style.css";

const props = defineProps({
  records: { type: Array, default: () => [] },
});

// --- Color utilities ---
const CLOUD_COLORS = [
  "#818cf8","#a78bfa","#60a5fa","#34d399",
  "#fbbf24","#f97316","#f472b6","#38bdf8",
  "#a3e635","#e879f9","#4ade80","#fb923c",
];

function _hashWord(w) {
  let h = 0;
  for (let i = 0; i < w.length; i++) h = (h * 31 + w.charCodeAt(i)) & 0xfffffff;
  return h;
}
function wordColor(word) {
  return CLOUD_COLORS[_hashWord(word) % CLOUD_COLORS.length];
}
function agentNodeColor(name) {
  const palette = ["#818cf8","#a78bfa","#60a5fa","#34d399","#fbbf24","#f97316","#f472b6","#38bdf8"];
  return palette[_hashWord(name) % palette.length];
}

// --- Custom node components ---
const WordNode = markRaw(defineComponent({
  name: "WordNode",
  props: { data: { type: Object, required: true } },
  setup(props) {
    return () =>
      h("div", { class: "wf-word-node", style: { "--nc": props.data.color } }, [
        h(Handle, { type: "target", position: Position.Left,  style: { background: props.data.color, border: "none" } }),
        h("span", { class: "wf-word-label" }, props.data.label),
        props.data.count > 1
          ? h("span", { class: "wf-word-badge" }, `×${props.data.count}`)
          : null,
        h(Handle, { type: "source", position: Position.Right, style: { background: props.data.color, border: "none" } }),
      ]);
  },
}));

const AgentNode = markRaw(defineComponent({
  name: "AgentNode",
  props: { data: { type: Object, required: true } },
  setup(props) {
    return () =>
      h("div", { class: "wf-agent-node", style: { "--nc": props.data.color } }, [
        h("span", { class: "wf-agent-icon" }, "◎"),
        h("span", { class: "wf-agent-label" }, props.data.label),
        h(Handle, { type: "source", position: Position.Right, style: { background: props.data.color, border: "none" } }),
      ]);
  },
}));

const nodeTypes = { word: WordNode, agent: AgentNode };

// --- Stop words ---
const GRAPH_STOP_WORDS = new Set([
  "the","and","for","not","are","with","this","that","from",
  "you","was","has","but","have","its","been","one","all",
  "can","had","let","var","true","false","null","none",
]);

// --- Word chain data ---
const wordChainData = computed(() => {
  const nodeCounts     = {};
  const edgeCounts     = {};
  const agentFirstEdge = {};

  for (const r of props.records) {
    if (!r.command) continue;
    const ag = r.agent || "unknown";
    const tokens = r.command
      .trim()
      .split(/\s+/)
      .map((t) => t.toLowerCase())
      .filter((t) => {
        const bare = t.replace(/^-+/, "");
        return bare.length >= 2 && !GRAPH_STOP_WORDS.has(bare) && !/^\d+$/.test(bare);
      });

    if (!tokens.length) continue;

    for (const t of tokens) nodeCounts[t] = (nodeCounts[t] || 0) + 1;

    const afKey = `${ag}|||${tokens[0]}`;
    agentFirstEdge[afKey] = (agentFirstEdge[afKey] || 0) + 1;

    for (let i = 0; i < tokens.length - 1; i++) {
      const key = `${tokens[i]}|||${tokens[i + 1]}`;
      edgeCounts[key] = (edgeCounts[key] || 0) + 1;
    }
  }

  const topWords = new Set(
    Object.entries(nodeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([w]) => w),
  );

  const agentSet = new Set(
    Object.keys(agentFirstEdge)
      .filter((k) => topWords.has(k.split("|||")[1]))
      .map((k) => k.split("|||")[0]),
  );

  const rawNodes = [];
  for (const ag of agentSet) {
    rawNodes.push({
      id: `agent:${ag}`,
      type: "agent",
      position: { x: 0, y: 0 },
      data: { label: ag, color: agentNodeColor(ag) },
    });
  }
  for (const word of topWords) {
    rawNodes.push({
      id: `word:${word}`,
      type: "word",
      position: { x: 0, y: 0 },
      data: { label: word, count: nodeCounts[word], color: wordColor(word) },
    });
  }

  const rawEdges = [];

  for (const [key, cnt] of Object.entries(agentFirstEdge)) {
    const [ag, word] = key.split("|||");
    if (!agentSet.has(ag) || !topWords.has(word)) continue;
    const ac = agentNodeColor(ag);
    rawEdges.push({
      id: `a:${ag}--w:${word}`,
      source: `agent:${ag}`,
      target: `word:${word}`,
      label: cnt > 1 ? String(cnt) : "",
      style: { stroke: ac, strokeWidth: Math.min(1 + cnt * 0.5, 4), opacity: 0.75 },
      labelStyle: { fill: "#52525b", fontSize: "10px" },
      labelBgStyle: { fill: "transparent" },
      markerEnd: { type: "arrowclosed", color: ac, width: 12, height: 12 },
    });
  }

  const wordEdgesRaw = Object.entries(edgeCounts)
    .filter(([key]) => {
      const [a, b] = key.split("|||");
      return topWords.has(a) && topWords.has(b) && a !== b;
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, 80);

  for (const [key, cnt] of wordEdgesRaw) {
    const [src, tgt] = key.split("|||");
    const w = Math.min(1 + cnt * 0.6, 5);
    rawEdges.push({
      id: `w:${src}--w:${tgt}`,
      source: `word:${src}`,
      target: `word:${tgt}`,
      label: cnt > 1 ? String(cnt) : "",
      animated: cnt >= 3,
      style: { stroke: "#3a3a44", strokeWidth: w },
      labelStyle: { fill: "#52525b", fontSize: "10px" },
      labelBgStyle: { fill: "transparent" },
      markerEnd: { type: "arrowclosed", color: "#3a3a44", width: 14, height: 14 },
    });
  }

  return { rawNodes, rawEdges };
});

// --- Dagre LR layout ---
const flowNodes = computed(() => {
  const { rawNodes, rawEdges } = wordChainData.value;
  if (!rawNodes.length) return [];

  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 55, ranksep: 130, marginx: 28, marginy: 28 });

  rawNodes.forEach((n) => {
    const isAgent = n.type === "agent";
    g.setNode(n.id, { width: isAgent ? 140 : 120, height: isAgent ? 42 : 36 });
  });
  rawEdges.forEach((e) => g.setEdge(e.source, e.target));
  dagre.layout(g);

  return rawNodes.map((n) => {
    const isAgent = n.type === "agent";
    const { x, y } = g.node(n.id);
    return { ...n, position: { x: x - (isAgent ? 70 : 60), y: y - (isAgent ? 21 : 18) } };
  });
});

const flowEdges = computed(() => wordChainData.value.rawEdges);

// --- Selection + command bar ---
const selectedNodeId = ref(null);
const copiedCmd      = ref(null);

function getUpstreamPaths(targetId, edgeList) {
  const parentsOf = {};
  for (const e of edgeList) {
    if (!parentsOf[e.target]) parentsOf[e.target] = [];
    parentsOf[e.target].push(e.source);
  }
  const allPaths = [];
  function dfs(nodeId, ahead, visited) {
    if (visited.has(nodeId)) return;
    const path = [nodeId, ...ahead];
    const parents = parentsOf[nodeId] || [];
    if (!parents.length) { allPaths.push(path); return; }
    const v = new Set(visited); v.add(nodeId);
    for (const p of parents) dfs(p, path, v);
  }
  dfs(targetId, [], new Set());
  return allPaths;
}

const highlightedIds = computed(() => {
  if (!selectedNodeId.value) return null;
  const paths = getUpstreamPaths(selectedNodeId.value, flowEdges.value);
  const ids = new Set();
  for (const path of paths) for (const id of path) ids.add(id);
  ids.add(selectedNodeId.value);
  return ids;
});

const computedFlowNodes = computed(() => {
  const hl = highlightedIds.value;
  return flowNodes.value.map((n) => ({
    ...n,
    class: !hl ? "" : hl.has(n.id) ? "node-hl" : "node-dim",
  }));
});

const computedFlowEdges = computed(() => {
  const hl = highlightedIds.value;
  if (!hl) return flowEdges.value;
  return flowEdges.value.map((e) => {
    const lit = hl.has(e.source) && hl.has(e.target);
    return {
      ...e,
      style: { ...e.style, opacity: lit ? 1 : 0.07 },
      animated: lit && e.animated,
    };
  });
});

const commandBarData = computed(() => {
  if (!selectedNodeId.value) return null;
  const nodeMap = Object.fromEntries(flowNodes.value.map((n) => [n.id, n]));
  const paths   = getUpstreamPaths(selectedNodeId.value, flowEdges.value);

  const seen = new Set();
  const commands = [];
  for (const path of paths) {
    const words   = path.filter((id) => id.startsWith("word:")).map((id) => nodeMap[id]?.data?.label ?? id.replace("word:", ""));
    const agentId = path.find((id) => id.startsWith("agent:"));
    const agent   = agentId ? agentId.replace("agent:", "") : null;
    const cmd     = words.join(" ");
    if (cmd && !seen.has(cmd)) { seen.add(cmd); commands.push({ agent, command: cmd }); }
  }

  const sel = nodeMap[selectedNodeId.value];
  return { nodeLabel: sel?.data?.label ?? selectedNodeId.value, commands };
});

function onNodeClick({ node }) {
  selectedNodeId.value = selectedNodeId.value === node.id ? null : node.id;
}

function onWrapClick(e) {
  if (
    e.target.closest(".vue-flow__node") ||
    e.target.closest(".vue-flow__edge") ||
    e.target.closest(".mg-cmd-bar")
  ) return;
  selectedNodeId.value = null;
}

async function copyCommand(text) {
  try {
    await navigator.clipboard.writeText(text);
    copiedCmd.value = text;
    setTimeout(() => { copiedCmd.value = null; }, 1800);
  } catch { /* ignore */ }
}
</script>

<style scoped>
.mg-root {
  width: 100%;
  height: 100%;
  position: relative;
  background: #0d0d10;
}
</style>

<style>
/* --- Vue Flow dark-theme overrides --- */
.vue-flow { background: #0d0d10; }
.vue-flow__pane { cursor: grab; }
.vue-flow__pane:active { cursor: grabbing; }

.vue-flow__node-word { background: transparent !important; border: none !important;
  padding: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
.vue-flow__node-word.selected { box-shadow: none !important; }
.vue-flow__node-agent { background: transparent !important; border: none !important;
  padding: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
.vue-flow__node-agent.selected { box-shadow: none !important; }

.vue-flow__edge-path { stroke: #3a3a44; }
.vue-flow__edge.animated .vue-flow__edge-path { stroke: #52526a; }
.vue-flow__edge-label { background: transparent !important; }
.vue-flow__edge-textwrapper text { fill: #52525b; font-size: 10px; font-family: var(--font-ui); }

.vue-flow__minimap { background: #111113; border: 1px solid #222225; }
.vue-flow__controls { background: #111113; border: 1px solid #222225; gap: 2px; }
.vue-flow__controls button {
  background: #111113; border: none; border-bottom: 1px solid #222225;
  color: #71717a; padding: 6px; display: flex; align-items: center; justify-content: center;
}
.vue-flow__controls button:hover { background: #1e1e24; color: #ededed; }
.vue-flow__controls button:last-child { border-bottom: none; }
.vue-flow__controls svg { fill: currentColor; }

.vue-flow__handle { width: 7px !important; height: 7px !important;
  border-radius: 50% !important; border: none !important; }
.vue-flow__handle-left  { left:  -4px !important; }
.vue-flow__handle-right { right: -4px !important; }

/* --- Node highlight / dim --- */
.vue-flow__node.node-dim {
  opacity: 0.1 !important;
  transition: opacity 0.2s ease;
  pointer-events: none;
}
.vue-flow__node.node-hl {
  opacity: 1 !important;
  transition: opacity 0.2s ease;
}

/* --- Command bar --- */
.mg-cmd-bar {
  position: absolute;
  bottom: 0; left: 0; right: 0;
  background: linear-gradient(to bottom, transparent 0%, rgba(13,13,16,0.98) 22%);
  padding: 32px 18px 14px;
  pointer-events: none;
  z-index: 10;
}
.mg-cmd-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  pointer-events: auto;
}
.mg-cmd-title { font-size: var(--text-size-sm); line-height: var(--text-leading-sm); color: var(--text-body); }
.mg-cmd-title strong { color: var(--text-strong); font-weight: 600; }
.mg-cmd-close {
  background: transparent; border: 1px solid #3f3f46; color: #71717a;
  border-radius: 4px; padding: 2px 7px; font-size: 11px; cursor: pointer;
  transition: color 0.15s, border-color 0.15s; pointer-events: auto;
}
.mg-cmd-close:hover { color: #ededed; border-color: #71717a; }

.mg-cmd-empty {
  font-size: 12px; color: #52525b; padding: 2px 0 6px; pointer-events: auto;
}
.mg-cmd-list {
  display: flex; flex-direction: column; gap: 6px;
  pointer-events: auto; max-height: 130px; overflow-y: auto;
}
.mg-cmd-item {
  display: flex; align-items: center; gap: 10px;
  background: rgba(255,255,255,0.03); border: 1px solid #26262e;
  border-radius: 7px; padding: 8px 12px;
}
.mg-cmd-agent {
  font-family: var(--font-ui); font-size: 10px; color: #818cf8;
  background: rgba(99,102,241,0.12); border-radius: 4px; padding: 2px 7px;
  white-space: nowrap; flex-shrink: 0;
}
.mg-cmd-text {
  font-family: var(--font-ui);
  font-size: 13px; color: #e2e8f0; flex: 1; letter-spacing: 0;
}
.mg-cmd-copy {
  background: transparent; border: 1px solid #3f3f46; color: #71717a;
  border-radius: 5px; padding: 3px 10px; font-size: 13px; cursor: pointer;
  flex-shrink: 0; transition: color 0.15s, border-color 0.15s; line-height: 1.4;
}
.mg-cmd-copy:hover { color: #ededed; border-color: #71717a; }

/* Slide-up transition */
.cmdbar-slide-enter-active { transition: transform 0.22s ease, opacity 0.22s ease; }
.cmdbar-slide-leave-active { transition: transform 0.15s ease, opacity 0.15s ease; }
.cmdbar-slide-enter-from,
.cmdbar-slide-leave-to { transform: translateY(20px); opacity: 0; }

/* --- Agent node --- */
.wf-agent-node {
  background: color-mix(in srgb, var(--nc) 14%, #0d0d10);
  border: 2px solid var(--nc); border-radius: 8px; padding: 8px 14px 8px 12px;
  display: flex; align-items: center; gap: 7px;
  box-shadow: 0 0 16px color-mix(in srgb, var(--nc) 28%, transparent);
}
.wf-agent-icon { font-size: 11px; color: var(--nc); opacity: 0.7; flex-shrink: 0; }
.wf-agent-label {
  font-family: var(--font-ui);
  font-size: 13px; font-weight: 700; color: var(--nc); line-height: 1; white-space: nowrap;
}

/* --- Word node --- */
.wf-word-node {
  background: color-mix(in srgb, var(--nc) 10%, #0d0d10);
  border: 1.5px solid var(--nc); border-radius: 7px; padding: 6px 12px 6px 10px;
  display: flex; align-items: center; gap: 6px;
  box-shadow: 0 0 10px color-mix(in srgb, var(--nc) 20%, transparent);
  transition: box-shadow 0.15s;
}
.wf-word-node:hover { box-shadow: 0 0 18px color-mix(in srgb, var(--nc) 40%, transparent); }
.wf-word-label {
  font-family: var(--font-ui);
  font-size: 12px; font-weight: 600; color: var(--nc); line-height: 1; white-space: nowrap;
}
.wf-word-badge {
  font-size: 10px;
  color: color-mix(in srgb, var(--nc) 55%, transparent);
  background: color-mix(in srgb, var(--nc) 12%, transparent);
  border-radius: 10px; padding: 1px 5px; line-height: 1.4; white-space: nowrap;
}
</style>
