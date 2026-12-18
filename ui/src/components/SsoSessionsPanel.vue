<!--
  Single Sign-On Sessions panel.
  Displays all CLI SSO sessions authorized from the browser with session name,
  device type (Windows, macOS, Linux, Mobile, etc.), date created, last used,
  and a Delete button to immediately revoke and remove the session.
-->
<template>
  <div class="sso-panel">
    <div class="sso-toolbar">
      <div class="sso-cmd-chip">
        <HugeiconsIcon :icon="TerminalIcon" :size="13" class="sso-cmd-icon" />
        <code>a2compute login --sso</code>
        <button
          type="button"
          class="ui-pill-btn xs"
          @click="copySsoCmd"
          title="Copy CLI sign-on command"
        >
          <HugeiconsIcon
            :icon="copiedCmd ? Tick01Icon : Copy01Icon"
            :size="11"
          />
          <span>{{ copiedCmd ? "Copied" : "Copy" }}</span>
        </button>
      </div>

      <button
        type="button"
        class="ui-pill-btn sm"
        :disabled="loading"
        @click="loadSessions"
        title="Refresh SSO sessions"
      >
        <HugeiconsIcon
          :icon="Refresh01Icon"
          :size="13"
          :class="{ spinning: loading }"
        />
        <span>Refresh</span>
      </button>
    </div>

    <div v-if="error" class="sso-err">{{ error }}</div>

    <div v-if="loading && sessions.length === 0" class="sso-empty">
      Loading single sign-on sessions…
    </div>
    <div v-else-if="sessions.length === 0" class="sso-empty">
      No active single sign-on sessions yet. Run
      <code>a2compute login --sso</code> in your terminal to sign in from this
      browser.
    </div>

    <div v-else class="sso-table-wrap">
      <table class="sso-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Device Type</th>
            <th>Date Created</th>
            <th>Last Used</th>
            <th class="sso-col-actions">Action</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in sessions" :key="s.id">
            <td class="sso-name">{{ s.name }}</td>
            <td>
              <span class="sso-device-badge" :class="deviceClass(s.deviceType)">
                {{ s.deviceType }}
              </span>
            </td>
            <td class="sso-ts">{{ formatDate(s.createdAt) }}</td>
            <td class="sso-ts">
              {{ s.lastUsedAt ? formatDate(s.lastUsedAt) : "Never" }}
            </td>
            <td class="sso-col-actions">
              <button
                type="button"
                class="ui-pill-btn xs danger"
                :disabled="deletingId === s.id"
                @click="deleteSession(s)"
              >
                {{ deletingId === s.id ? "Deleting…" : "Delete" }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import {
  deleteSsoSessionApi,
  fetchSsoSessionsApi,
} from "../helpers/fleetApi.js";
import { useConfirm } from "../helpers/useConfirm.js";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Copy01Icon,
  Refresh01Icon,
  TerminalIcon,
  Tick01Icon,
} from "@hugeicons/core-free-icons";

const { show: confirmDialog } = useConfirm();

const sessions = ref([]);
const loading = ref(true);
const deletingId = ref(null);
const error = ref("");
const copiedCmd = ref(false);

async function loadSessions() {
  loading.value = true;
  error.value = "";
  try {
    const res = await fetchSsoSessionsApi(null);
    sessions.value = res.sessions || [];
  } catch (err) {
    error.value = err.message || "Could not load single sign-on sessions";
  } finally {
    loading.value = false;
  }
}

async function deleteSession(s) {
  if (
    !(await confirmDialog({
      title: "Delete SSO session",
      message: `Delete "${s.name}" (${s.deviceType})? Any CLI using this single sign-on session will immediately lose access.`,
      confirmLabel: "Delete",
    }))
  ) {
    return;
  }

  deletingId.value = s.id;
  error.value = "";
  try {
    await deleteSsoSessionApi(null, s.id);
    sessions.value = sessions.value.filter((item) => item.id !== s.id);
  } catch (err) {
    error.value = err.message || "Failed to delete single sign-on session";
  } finally {
    deletingId.value = null;
  }
}

async function copySsoCmd() {
  try {
    await navigator.clipboard?.writeText("a2compute login --sso");
    copiedCmd.value = true;
    setTimeout(() => {
      copiedCmd.value = false;
    }, 1800);
  } catch {}
}

function deviceClass(deviceType) {
  const v = String(deviceType || "").toLowerCase();
  if (v.includes("win")) return "dev-windows";
  if (v.includes("mac")) return "dev-mac";
  if (v.includes("linux")) return "dev-linux";
  if (v.includes("mobile") || v.includes("android") || v.includes("ios")) {
    return "dev-mobile";
  }
  return "dev-other";
}

function formatDate(iso) {
  return String(iso).slice(0, 16).replace("T", " ");
}

onMounted(loadSessions);
</script>

<style scoped>
.sso-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-family: var(--font-ui);
}

.sso-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.sso-cmd-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--bg-inset);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 5px 6px 5px 10px;
}

.sso-cmd-icon {
  color: #a1a1aa;
  flex-shrink: 0;
}

.sso-cmd-chip code {
  font-family: var(--font-ui);
  font-size: 12px;
  color: var(--text);
}

.sso-cmd-copy {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--surface2);
  border: 1px solid var(--border);
  color: var(--text-secondary);
  border-radius: var(--radius);
  padding: 3px 8px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.sso-cmd-copy:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.sso-refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: 1px solid var(--border);
  color: var(--text-secondary);
  border-radius: 8px;
  padding: 6px 11px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background-color 0.15s ease;
}

.sso-refresh-btn:hover:not(:disabled) {
  border-color: var(--border2);
  color: var(--text);
  background: var(--surface2);
}

.sso-refresh-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.spinning {
  animation: sso-spin 0.9s linear infinite;
}

@keyframes sso-spin {
  to {
    transform: rotate(360deg);
  }
}

.sso-err {
  color: #fca5a5;
  background: rgba(239, 68, 68, 0.08);
  border: 1px solid rgba(239, 68, 68, 0.25);
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12px;
}

.sso-empty {
  color: var(--text-body);
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  padding: 20px 16px;
  text-align: center;
  border: 1px dashed var(--border);
  border-radius: var(--radius-card);
  background: var(--bg-inset);
}

.sso-empty code {
  background: var(--surface2);
  padding: 2px 6px;
  border-radius: 4px;
  color: #c7d2fe;
  font-family: var(--font-ui);
  font-size: 12px;
}

.sso-table-wrap {
  border: 1px solid var(--card-border);
  border-radius: var(--radius-card);
  overflow-x: auto;
  background: var(--bg-inset);
}

.sso-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
}

.sso-table thead {
  background: var(--card-bg);
}

.sso-table th {
  text-align: left;
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 10px 14px;
  border-bottom: 1px solid var(--card-border);
  white-space: nowrap;
}

.sso-table td {
  padding: 11px 14px;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--text-body);
  vertical-align: middle;
}

.sso-table tbody tr:last-child td {
  border-bottom: none;
}

.sso-table tbody tr {
  transition: background-color 0.12s ease;
}

.sso-table tbody tr:hover {
  background: rgba(255, 255, 255, 0.025);
}

.sso-name {
  font-weight: 600;
  color: var(--text-heading);
}

.sso-device-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
}

.sso-device-badge.dev-windows {
  background: rgba(56, 189, 248, 0.12);
  color: #7dd3fc;
  border: 1px solid rgba(56, 189, 248, 0.24);
}

.sso-device-badge.dev-mac {
  background: rgba(167, 139, 250, 0.14);
  color: #c4b5fd;
  border: 1px solid rgba(167, 139, 250, 0.24);
}

.sso-device-badge.dev-linux {
  background: rgba(251, 191, 36, 0.12);
  color: #fcd34d;
  border: 1px solid rgba(251, 191, 36, 0.24);
}

.sso-device-badge.dev-mobile {
  background: rgba(0, 229, 160, 0.12);
  color: #6ee7b7;
  border: 1px solid rgba(0, 229, 160, 0.24);
}

.sso-device-badge.dev-other {
  background: rgba(161, 161, 170, 0.12);
  color: #d4d4d8;
  border: 1px solid rgba(161, 161, 170, 0.22);
}

.sso-ts {
  color: var(--muted);
  font-family: var(--font-ui);
  font-size: 11.5px;
  white-space: nowrap;
}

.sso-col-actions {
  text-align: right;
  white-space: nowrap;
}

.sso-delete-btn {
  background: transparent;
  border: 1px solid rgba(239, 68, 68, 0.32);
  color: #f87171;
  border-radius: 6px;
  padding: 4px 10px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;
}

.sso-delete-btn:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.55);
}

.sso-delete-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
