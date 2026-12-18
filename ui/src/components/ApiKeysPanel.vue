<!--
  Reusable API Key management panel.
  Supports creating prefixed `a2c_pk_*` keys, copying ready-to-run `a2compute`
  CLI config commands, listing key metadata, and revoking compromised keys.
  Reused in both ProfileView.vue and WorkspaceSettingsModal.vue.
-->
<template>
  <div class="ak-panel">
    <div class="ak-toolbar">
      <div class="ak-cmd-chip">
        <HugeiconsIcon :icon="TerminalIcon" :size="13" class="ak-cmd-icon" />
        <code>a2compute config --apikey a2c_pk_....</code>
        <button
          type="button"
          class="ui-pill-btn xs"
          @click="copy('a2compute config --apikey a2c_pk_....', 'example-cli')"
          title="Copy CLI config command"
        >
          <HugeiconsIcon
            :icon="copiedField === 'example-cli' ? Tick01Icon : Copy01Icon"
            :size="11"
          />
          <span>{{ copiedField === "example-cli" ? "Copied" : "Copy" }}</span>
        </button>
      </div>

      <button
        type="button"
        class="ui-pill-btn sm"
        :disabled="loading"
        @click="loadKeys"
        title="Refresh API keys"
      >
        <HugeiconsIcon
          :icon="Refresh01Icon"
          :size="13"
          :class="{ spinning: loading }"
        />
        <span>Refresh</span>
      </button>
    </div>

    <form class="ak-create-row" @submit.prevent="createKey">
      <input
        v-model="keyName"
        class="ak-input"
        placeholder="Key label (e.g. MacBook CLI, CI Agent)"
        required
      />
      <select v-model="expiresInDays" class="ak-select" title="Expiration">
        <option :value="null">No expiry</option>
        <option :value="30">30 days</option>
        <option :value="90">90 days</option>
        <option :value="365">1 year</option>
      </select>
      <button type="submit" class="ui-pill-btn primary" :disabled="creating">
        {{ creating ? "Generating…" : "Generate API Key" }}
      </button>
    </form>

    <div v-if="error" class="ak-err">{{ error }}</div>

    <!-- Newly created secret reveal card -->
    <div v-if="createdSecret" class="ak-secret-box">
      <div class="ak-secret-head">
        <span>New API Key Created</span>
        <button type="button" class="ui-pill-btn xs ghost" @click="createdSecret = null">
          Dismiss
        </button>
      </div>

      <div class="ak-copy-line">
        <code>{{ createdSecret }}</code>
        <button
          type="button"
          class="ui-pill-btn xs primary"
          @click="copy(createdSecret, 'key')"
        >
          {{ copiedField === "key" ? "Copied" : "Copy Key" }}
        </button>
      </div>

      <div class="ak-cli-label">
        Configure your CLI (uses default URL unless <code>--url</code> is
        specified):
      </div>
      <div class="ak-copy-line">
        <code>a2compute config --apikey {{ createdSecret }}</code>
        <button
          type="button"
          class="ui-pill-btn xs"
          @click="copy(`a2compute config --apikey ${createdSecret}`, 'cli')"
        >
          {{ copiedField === "cli" ? "Copied" : "Copy CLI" }}
        </button>
      </div>

      <div class="ak-cli-label">Or pass directly via HTTP header:</div>
      <code class="ak-header-hint">x-api-key: {{ createdSecret }}</code>
    </div>

    <div v-if="loading" class="ak-empty">Loading API keys…</div>
    <div v-else-if="keys.length === 0" class="ak-empty">
      No API keys generated yet. Create one above, then run
      <code>a2compute config --apikey &lt;KEY&gt;</code>.
    </div>

    <div v-else class="ak-table-wrap">
      <table class="ak-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Prefix</th>
            <th>Status</th>
            <th>Last Used</th>
            <th>Expires</th>
            <th class="ak-col-actions">Action</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="k in keys" :key="k.id">
            <td class="ak-name">{{ k.name }}</td>
            <td>
              <code class="ak-prefix">{{ k.keyPrefix }}…</code>
            </td>
            <td>
              <span class="ak-badge" :class="k.active ? 'active' : 'revoked'">
                {{ k.revokedAt ? "Revoked" : k.active ? "Active" : "Expired" }}
              </span>
            </td>
            <td class="ak-ts">
              {{ k.lastUsedAt ? formatDate(k.lastUsedAt) : "Never" }}
            </td>
            <td class="ak-ts">
              {{ k.expiresAt ? formatDate(k.expiresAt) : "Never" }}
            </td>
            <td class="ak-col-actions">
              <div v-if="k.active" class="ak-actions">
                <button
                  type="button"
                  class="ui-pill-btn xs"
                  :disabled="!k.canCopy || copyingKeyId === k.id"
                  :title="
                    k.canCopy
                      ? 'Copy full API key'
                      : 'Not available for keys created before key copying was enabled'
                  "
                  @click="copyExistingKey(k)"
                >
                  {{
                    copyingKeyId === k.id
                      ? "Copying…"
                      : copiedField === `row:${k.id}`
                        ? "Copied"
                        : "Copy Key"
                  }}
                </button>
                <button
                  type="button"
                  class="ui-pill-btn xs danger"
                  @click="revokeKey(k)"
                >
                  Delete
                </button>
              </div>
              <span v-else class="ak-ts">—</span>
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
  createApiKeyApi,
  fetchApiKeySecretApi,
  fetchApiKeysApi,
  revokeApiKeyApi,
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

const keys = ref([]);
const loading = ref(true);
const creating = ref(false);
const error = ref("");
const keyName = ref("");
const expiresInDays = ref(90);
const createdSecret = ref(null);
const copiedField = ref("");
const copyingKeyId = ref("");
const revealedKeys = new Map();

async function loadKeys() {
  loading.value = true;
  error.value = "";
  try {
    const res = await fetchApiKeysApi(null);
    keys.value = res.apiKeys || [];
  } catch (err) {
    error.value = err.message || "Could not load API keys";
  } finally {
    loading.value = false;
  }
}

async function createKey() {
  if (!keyName.value.trim() || creating.value) return;
  creating.value = true;
  error.value = "";
  try {
    const res = await createApiKeyApi(null, {
      name: keyName.value.trim(),
      expiresInDays: expiresInDays.value,
    });
    createdSecret.value = res.rawKey;
    if (res.apiKey?.id && res.rawKey) {
      revealedKeys.set(res.apiKey.id, res.rawKey);
    }
    keyName.value = "";
    await loadKeys();
  } catch (err) {
    error.value = err.message || "Failed to generate API key";
  } finally {
    creating.value = false;
  }
}

async function revokeKey(k) {
  if (
    !(await confirmDialog({
      title: "Delete API key",
      message: `Delete "${k.name}" (${k.keyPrefix}…)? Any CLI or script using it will immediately lose access.`,
      confirmLabel: "Delete",
    }))
  ) {
    return;
  }
  try {
    await revokeApiKeyApi(null, k.id);
    revealedKeys.delete(k.id);
    await loadKeys();
  } catch (err) {
    error.value = err.message || "Failed to revoke API key";
  }
}

async function copyExistingKey(k) {
  if (!k.canCopy || copyingKeyId.value === k.id) return;
  error.value = "";
  let rawKey = revealedKeys.get(k.id);
  if (!rawKey) {
    copyingKeyId.value = k.id;
    try {
      const res = await fetchApiKeySecretApi(null, k.id);
      rawKey = res.rawKey;
      if (rawKey) {
        revealedKeys.set(k.id, rawKey);
      }
    } catch (err) {
      error.value = err.message || "Failed to retrieve API key";
      return;
    } finally {
      copyingKeyId.value = "";
    }
  }
  if (rawKey) {
    await copy(rawKey, `row:${k.id}`);
  }
}

function fallbackCopyText(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(textarea);
  if (!ok) {
    throw new Error("Copy command failed");
  }
}

async function copy(val, tag) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(val);
    } else {
      fallbackCopyText(val);
    }
    copiedField.value = tag;
    setTimeout(() => {
      if (copiedField.value === tag) copiedField.value = "";
    }, 1800);
  } catch {
    try {
      fallbackCopyText(val);
      copiedField.value = tag;
      setTimeout(() => {
        if (copiedField.value === tag) copiedField.value = "";
      }, 1800);
    } catch {
      error.value = "Could not copy API key to clipboard";
    }
  }
}

function formatDate(iso) {
  return String(iso).slice(0, 16).replace("T", " ");
}

onMounted(loadKeys);
</script>

<style scoped>
.ak-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-family: var(--font-sans);
}

.ak-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.ak-cmd-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--bg-inset);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 5px 6px 5px 10px;
  max-width: 100%;
  overflow-x: auto;
}

.ak-cmd-icon {
  color: #a1a1aa;
  flex-shrink: 0;
}

.ak-cmd-chip code {
  font-family: var(--font-ui);
  font-size: 12px;
  color: var(--text);
  white-space: nowrap;
}

.ak-cmd-copy {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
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

.ak-cmd-copy:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.ak-refresh-btn {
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

.ak-refresh-btn:hover:not(:disabled) {
  border-color: var(--border2);
  color: var(--text);
  background: var(--surface2);
}

.ak-refresh-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.spinning {
  animation: ak-spin 0.9s linear infinite;
}

@keyframes ak-spin {
  to {
    transform: rotate(360deg);
  }
}

.ak-create-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.ak-input {
  flex: 1;
  min-width: 190px;
  background: var(--bg-inset);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 12px;
  color: var(--text-heading);
  font-family: inherit;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  outline: none;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.ak-input::placeholder {
  color: var(--text-faint);
}

.ak-input:hover,
.ak-select:hover {
  border-color: var(--border2);
}

.ak-input:focus,
.ak-select:focus {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.15);
}

.ak-select {
  background: #141417;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 12px;
  color: var(--text-heading);
  color-scheme: dark;
  font-family: inherit;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  outline: none;
  cursor: pointer;
}

.ak-select option {
  background: #141417;
  color: var(--text-heading);
}

.ak-primary-btn {
  background: var(--primary);
  color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
  padding: 9px 15px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    transform 0.1s ease;
}

.ak-primary-btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.ak-primary-btn:active:not(:disabled) {
  transform: translateY(0.5px);
}

.ak-primary-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.ak-err {
  color: #fca5a5;
  background: rgba(239, 68, 68, 0.08);
  border: 1px solid rgba(239, 68, 68, 0.25);
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12px;
}

.ak-secret-box {
  background: rgba(16, 185, 129, 0.07);
  border: 1px solid rgba(16, 185, 129, 0.28);
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ak-secret-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  font-weight: 600;
  color: #6ee7b7;
}

.ak-dismiss {
  background: transparent;
  border: none;
  color: var(--text-body);
  font-family: inherit;
  font-size: 11px;
  cursor: pointer;
}

.ak-dismiss:hover {
  color: var(--text-heading);
}

.ak-copy-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  background: var(--bg-inset);
  border: 1px solid var(--border);
  border-radius: 7px;
  padding: 7px 10px;
  overflow-x: auto;
}

.ak-copy-line code,
.ak-header-hint {
  font-family: var(--font-ui);
  font-size: 12px;
  color: var(--text);
  word-break: break-all;
}

.ak-cli-label {
  font-size: 11px;
  color: var(--text-secondary);
  margin-top: 2px;
}

.ak-copy-btn {
  flex-shrink: 0;
  background: var(--surface2);
  border: 1px solid var(--border);
  color: var(--text);
  border-radius: var(--radius);
  padding: 4px 10px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;
}

.ak-copy-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  border-color: var(--border2);
  color: #ffffff;
}

.ak-copy-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.ak-empty {
  color: var(--text-body);
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  padding: 20px 16px;
  text-align: center;
  border: 1px dashed var(--border);
  border-radius: var(--radius-card);
  background: var(--bg-inset);
}

.ak-empty code {
  background: var(--surface2);
  padding: 2px 6px;
  border-radius: 4px;
  color: #c7d2fe;
  font-family: var(--font-ui);
  font-size: 12px;
}

.ak-table-wrap {
  border: 1px solid var(--card-border);
  border-radius: var(--radius-card);
  overflow-x: auto;
  background: var(--bg-inset);
}

.ak-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
}

.ak-table thead {
  background: var(--card-bg);
}

.ak-table th {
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

.ak-table td {
  padding: 11px 14px;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--text-body);
  vertical-align: middle;
}

.ak-table tbody tr:last-child td {
  border-bottom: none;
}

.ak-table tbody tr {
  transition: background-color 0.12s ease;
}

.ak-table tbody tr:hover {
  background: rgba(255, 255, 255, 0.025);
}

.ak-name {
  font-weight: 500;
  color: var(--text);
}

.ak-prefix {
  font-family: var(--font-ui);
  font-size: 11.5px;
  color: var(--text-secondary);
  background: var(--surface2);
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--border);
}

.ak-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
}

.ak-badge.active {
  background: rgba(0, 229, 160, 0.12);
  color: #34d399;
  border: 1px solid rgba(0, 229, 160, 0.22);
}

.ak-badge.revoked {
  background: rgba(239, 68, 68, 0.12);
  color: #f87171;
  border: 1px solid rgba(239, 68, 68, 0.22);
}

.ak-ts {
  color: var(--muted);
  font-family: var(--font-ui);
  font-size: 11.5px;
  white-space: nowrap;
}

.ak-col-actions {
  text-align: right;
  white-space: nowrap;
}

.ak-actions {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.ak-revoke-btn {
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

.ak-revoke-btn:hover {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.55);
}
</style>
