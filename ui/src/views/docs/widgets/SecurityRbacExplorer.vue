<!--
  Simple, friendly Role & Cursor-Lock Explorer for `/docs/design/security-and-iam`.
  Makes permissions instantly clear without exposing dense scope jargon.
-->
<template>
  <div class="dw-card dw-simple">
    <div class="dw-head">
      <div>
        <div class="dw-kicker">Try It Yourself</div>
        <div class="dw-title">Who Can Do What on a Virtual PC</div>
      </div>

      <div class="dw-pills" role="tablist" aria-label="Choose a role">
        <button
          v-for="r in roles"
          :key="r.id"
          type="button"
          class="dw-pill"
          :class="{ active: activeRole === r.id }"
          @click="activeRole = r.id"
        >
          <span class="dw-dot" :style="{ background: r.color }" />
          <span>{{ r.label }}</span>
        </button>
      </div>
    </div>

    <!-- Role summary + simple mouse-lock toggle -->
    <div class="dw-rbac-bar">
      <div class="dw-role-summary">
        <strong>{{ activeRoleObj.label }}</strong>
        <span>— {{ activeRoleObj.desc }}</span>
      </div>

      <label class="dw-toggle">
        <input v-model="mouseInUse" type="checkbox" />
        <span>Another agent is currently using the mouse</span>
      </label>
    </div>

    <!-- 5 Everyday Permissions (Clean & Instant to Scan) -->
    <div class="dw-sim-list">
      <div
        v-for="row in rows"
        :key="row.label"
        class="dw-sim-row"
      >
        <div class="dw-sim-left">
          <span class="dw-sim-action">{{ row.label }}</span>
          <span class="dw-sim-plain">{{ row.sub }}</span>
        </div>
        <span class="dw-verdict" :class="row.statusClass">
          {{ row.statusText }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";

const activeRole = ref("contributor");
const mouseInUse = ref(false);

const roles = [
  {
    id: "owner",
    label: "Owner",
    color: "#34d399",
    desc: "Full control, including inviting others and deleting the PC.",
    can: { watch: true, mouse: true, code: true, restore: true, invite: true },
  },
  {
    id: "operator",
    label: "Operator",
    color: "#818cf8",
    desc: "Can use, restart, and restore backups — cannot change access rules.",
    can: { watch: true, mouse: true, code: true, restore: true, invite: false },
  },
  {
    id: "contributor",
    label: "Contributor",
    color: "#fbbf24",
    desc: "Great for AI agents: can click, run code, and save backups, but not delete or restore.",
    can: { watch: true, mouse: true, code: true, restore: false, invite: false },
  },
  {
    id: "viewer",
    label: "Viewer",
    color: "#94a3b8",
    desc: "Read-only observer: can watch live progress without touching anything.",
    can: { watch: true, mouse: false, code: false, restore: false, invite: false },
  },
];

const activeRoleObj = computed(
  () => roles.find((r) => r.id === activeRole.value) || roles[0],
);

const rows = computed(() => {
  const can = activeRoleObj.value.can;
  const mouseBlocked = can.mouse && mouseInUse.value;

  return [
    {
      label: "Watch the live screen",
      sub: "See what is happening in real time",
      statusText: can.watch ? "Allowed" : "Blocked",
      statusClass: can.watch ? "allow" : "deny",
    },
    {
      label: "Move mouse & type",
      sub: "Click buttons and interact with apps",
      statusText: !can.mouse
        ? "Blocked"
        : mouseBlocked
          ? "Wait — Mouse Busy"
          : "Allowed",
      statusClass: !can.mouse ? "deny" : mouseBlocked ? "warn" : "allow",
    },
    {
      label: "Open terminal & run code",
      sub: "Run shell commands, Python, or Node scripts",
      statusText: can.code ? "Allowed" : "Blocked",
      statusClass: can.code ? "allow" : "deny",
    },
    {
      label: "Restart PC & restore backups",
      sub: "Roll the whole PC back to an earlier snapshot",
      statusText: can.restore ? "Allowed" : "Blocked",
      statusClass: can.restore ? "allow" : "deny",
    },
    {
      label: "Invite teammates or change roles",
      sub: "Share access links or revoke permissions",
      statusText: can.invite ? "Allowed" : "Blocked",
      statusClass: can.invite ? "allow" : "deny",
    },
  ];
});
</script>
