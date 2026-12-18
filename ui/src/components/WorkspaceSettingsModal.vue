<template>
  <Transition name="modal">
    <div
      v-if="modelValue"
      class="modal-backdrop"
      @click.self="$emit('update:modelValue', false)"
    >
      <div class="ws-settings-modal">
        <div class="ws-settings-sidebar">
          <div class="settings-nav-group">
            <div class="nav-group-title">
              {{
                store.activeWorkspace ? store.activeWorkspace.name : "Workspace"
              }}
            </div>
            <button
              class="settings-nav-item"
              :class="{ active: activeTab === 'workspace' }"
              @click="activeTab = 'workspace'"
            >
              Workspace
            </button>
            <button
              class="settings-nav-item"
              :class="{ active: activeTab === 'members' }"
              @click="activeTab = 'members'"
            >
              Members
            </button>
            <button
              class="settings-nav-item"
              :class="{ active: activeTab === 'shares' }"
              @click="activeTab = 'shares'"
            >
              Shared Folders
            </button>
          </div>
          <div class="settings-nav-group">
            <div class="nav-group-title">{{ authStore.principalName }}</div>
            <button
              class="settings-nav-item"
              :class="{ active: activeTab === 'profile' }"
              @click="activeTab = 'profile'"
            >
              Profile
            </button>
            <button
              class="settings-nav-item"
              :class="{ active: activeTab === 'apikeys' }"
              @click="activeTab = 'apikeys'"
            >
              API keys
            </button>
          </div>
        </div>

        <div class="ws-settings-content">
          <div class="settings-content-header">
            <h2 class="settings-title">Workspace settings</h2>
            <button
              class="ui-circle-btn sm"
              @click="$emit('update:modelValue', false)"
              aria-label="Close"
            >
              <HugeiconsIcon :icon="Cancel01Icon" :size="14" />
            </button>
          </div>
          <div class="settings-body">
            <div v-if="activeTab === 'workspace'" class="settings-tab-content">
              <div class="field-row">
                <div
                  class="icon-picker-box"
                  @click="triggerIconUpload"
                  title="Change workspace logo"
                >
                  <img
                    v-if="store.activeWorkspace?.icon"
                    :src="store.activeWorkspace.icon"
                    class="ws-settings-logo-img"
                    alt="Logo"
                  />
                  <HugeiconsIcon
                    v-else
                    :icon="Compass01Icon"
                    :size="40"
                    color="#fff"
                  />
                </div>
                <input
                  ref="fileInput"
                  type="file"
                  accept="image/*"
                  class="hidden-file-input"
                  @change="handleIconUpload"
                />
                <div class="field-group flex-1">
                  <label class="field-label">Name</label>
                  <input
                    v-model="wsEditName"
                    class="settings-input"
                    @input="updateWsName"
                    placeholder="Workspace name"
                  />
                </div>
              </div>
              <div class="field-group mt-6">
                <label class="field-label">Workspace ID</label>
                <div class="copy-input-group">
                  <input
                    :value="
                      store.activeWorkspace ? store.activeWorkspace.id : ''
                    "
                    readonly
                    class="settings-input readonly"
                  />
                  <button class="ui-pill-btn sm" @click="copyWsId" title="Copy ID">
                    <HugeiconsIcon :icon="Copy01Icon" :size="13" />
                    <span>{{ copiedWsId ? "Copied" : "Copy" }}</span>
                  </button>
                </div>
              </div>
              <div class="settings-divider mt-8" />
              <div class="danger-zone-section mt-6">
                <h3 class="danger-zone-title">Danger zone</h3>
                <div class="danger-zone-row">
                  <span class="danger-desc"
                    >Permanently delete this workspace and all its
                    computers.</span
                  >
                  <button class="ui-pill-btn sm danger" @click="deleteWorkspace">
                    Delete workspace
                  </button>
                </div>
              </div>
            </div>
            <div v-else-if="activeTab === 'shares'" class="settings-tab-content">
              <form class="share-create-row" @submit.prevent="createShare">
                <input
                  v-model="newShareName"
                  class="settings-input"
                  placeholder="New shared folder name (e.g. team-data)"
                />
                <button type="submit" class="ui-pill-btn primary" :disabled="shareBusy">
                  Create
                </button>
              </form>

              <div v-if="shares.length === 0" class="placeholder-text" style="margin-top:16px">
                <p>No shared folders yet. Create one to share files across PCs at <code>/mnt/shared/&lt;name&gt;</code>.</p>
              </div>

              <div v-else class="shares-list">
                <div v-for="s in shares" :key="s.id" class="share-card">
                  <div class="share-card-head">
                    <div>
                      <strong>{{ s.name }}</strong>
                      <span class="share-vol">{{ s.volumeName }}</span>
                    </div>
                    <button class="ui-pill-btn xs danger" @click="removeShare(s)" :disabled="shareBusy">
                      Delete
                    </button>
                  </div>

                  <div class="share-mounts">
                    <span v-for="m in s.mounts" :key="m.containerName" class="share-mount-pill">
                      {{ m.containerName }} ({{ m.mode }})
                      <button @click="detachShare(s, m.containerName)" title="Detach">×</button>
                    </span>
                  </div>

                  <div class="share-attach-row">
                    <select v-model="attachPc[s.id]" class="settings-input">
                      <option value="">Attach to PC…</option>
                      <option
                        v-for="c in containerStore.containers"
                        :key="c.id"
                        :value="c.name"
                      >
                        {{ c.name }}
                      </option>
                    </select>
                    <select v-model="attachMode[s.id]" class="settings-input" style="width:80px">
                      <option value="rw">rw</option>
                      <option value="ro">ro</option>
                    </select>
                    <button class="ui-pill-btn primary" @click="attachShare(s)" :disabled="shareBusy">
                      Attach
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div v-else-if="activeTab === 'apikeys'" class="settings-tab-content">
              <div v-if="authStore.hasAccount">
                <ApiKeysPanel />
              </div>
              <div v-else class="placeholder-text">
                <p>Sign in with a registered account on <code>/login</code> to generate CLI API keys.</p>
              </div>
            </div>
            <div v-else-if="activeTab === 'profile'" class="settings-tab-content">
              <div class="field-group" v-if="authStore.hasAccount">
                <label class="field-label">Account Identity</label>
                <p style="font-size: var(--text-size-sm); line-height: var(--text-leading-sm); color: var(--text-body); margin: 4px 0 12px">
                  <strong>{{ authStore.principalName }}</strong> (@{{ authStore.username }}) — {{ authStore.user?.email }}
                </p>
                <button class="ui-pill-btn primary" @click="openFullProfilePage">
                  Open Full Profile &amp; Security Page
                </button>
              </div>
              <div v-else class="placeholder-text">
                <p>Using local bootstrap identity. Register or sign in on <code>/login</code> to manage a personal profile.</p>
              </div>
            </div>
            <div v-else class="settings-tab-content flex-center">
              <div class="placeholder-text">
                <h3>{{ activeTab.toUpperCase() }}</h3>
                <p>Settings tab content for {{ activeTab }}.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
// Two-column settings modal: sidebar tab nav + content area.
// Props: modelValue (Boolean v-model), initialTab (String)
// Emits: update:modelValue

import { ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useWorkspaceStore } from "../stores/useWorkspaceStore.js";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useConfirm } from "../helpers/useConfirm.js";
import { readImageFile } from "../helpers/utils.js";
import ApiKeysPanel from "./ApiKeysPanel.vue";
import {
  fetchSharesApi,
  createShareApi,
  attachShareApi,
  detachShareApi,
  deleteShareApi,
} from "../helpers/fleetApi.js";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Cancel01Icon,
  Compass01Icon,
  Copy01Icon,
} from "@hugeicons/core-free-icons";

const props = defineProps({
  modelValue: Boolean,
  initialTab: { type: String, default: "workspace" },
});
const emit = defineEmits(["update:modelValue"]);

const router = useRouter();
const authStore = useAuthStore();
const store = useWorkspaceStore();
const containerStore = useContainerStore();
const { show: confirmDialog } = useConfirm();
const activeTab = ref(props.initialTab);
const wsEditName = ref("");
const fileInput = ref(null);
const shares = ref([]);
const newShareName = ref("");
const shareBusy = ref(false);
const attachPc = ref({});
const attachMode = ref({});
const copiedWsId = ref(false);

function openFullProfilePage() {
  emit("update:modelValue", false);
  router.push("/profile");
}

async function loadShares() {
  try {
    const res = await fetchSharesApi(null);
    shares.value = res.shares || [];
    for (const s of shares.value) {
      if (!attachMode.value[s.id]) attachMode.value[s.id] = "rw";
    }
  } catch {
    shares.value = [];
  }
}

async function createShare() {
  if (!newShareName.value.trim() || shareBusy.value) return;
  shareBusy.value = true;
  try {
    await createShareApi(null, {
      name: newShareName.value.trim(),
      workspaceId: store.activeWorkspaceId,
    });
    newShareName.value = "";
    await loadShares();
  } catch (err) {
    alert(err.message);
  } finally {
    shareBusy.value = false;
  }
}

async function attachShare(s) {
  const pc = attachPc.value[s.id];
  if (!pc || shareBusy.value) return;
  shareBusy.value = true;
  try {
    await attachShareApi(null, s.name, {
      containerName: pc,
      mode: attachMode.value[s.id] || "rw",
    });
    attachPc.value[s.id] = "";
    await loadShares();
  } catch (err) {
    alert(err.message);
  } finally {
    shareBusy.value = false;
  }
}

async function detachShare(s, pcName) {
  if (shareBusy.value) return;
  shareBusy.value = true;
  try {
    await detachShareApi(null, s.name, pcName);
    await loadShares();
  } catch (err) {
    alert(err.message);
  } finally {
    shareBusy.value = false;
  }
}

async function removeShare(s) {
  if (shareBusy.value) return;
  shareBusy.value = true;
  try {
    await deleteShareApi(null, s.name);
    await loadShares();
  } catch (err) {
    alert(err.message);
  } finally {
    shareBusy.value = false;
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      activeTab.value = props.initialTab;
      wsEditName.value = store.activeWorkspace?.name || "";
      if (activeTab.value === "shares") loadShares();
    }
  },
);

watch(activeTab, (tab) => {
  if (tab === "shares") loadShares();
});

watch(
  () => props.initialTab,
  (tab) => {
    if (props.modelValue) activeTab.value = tab;
  },
);

function triggerIconUpload() {
  fileInput.value?.click();
}

async function handleIconUpload(e) {
  const file = e.target.files?.[0];
  if (!file || !store.activeWorkspace) return;
  try {
    const icon = await readImageFile(file);
    store.updateWorkspaceIcon(store.activeWorkspaceId, icon);
  } catch (err) {
    alert(err.message);
  }
}

function updateWsName() {
  if (store.activeWorkspace && wsEditName.value.trim()) {
    store.renameWorkspace(store.activeWorkspaceId, wsEditName.value);
  }
}

function copyWsId() {
  if (store.activeWorkspace?.id) {
    navigator.clipboard.writeText(store.activeWorkspace.id);
    copiedWsId.value = true;
    setTimeout(() => {
      copiedWsId.value = false;
    }, 1600);
  }
}

async function deleteWorkspace() {
  if (!store.activeWorkspace) return;
  const confirmed = await confirmDialog({
    title: "Delete workspace",
    message: `"${store.activeWorkspace.name}" will be permanently deleted. Containers inside will be detached but not removed.`,
    confirmLabel: "Delete",
  });
  if (!confirmed) return;
  await store.deleteWorkspace(store.activeWorkspaceId);
  emit("update:modelValue", false);
}
</script>

<style scoped>
.share-create-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.share-create-row .settings-input {
  flex: 1;
}
.shares-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 16px;
}
.share-card {
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  padding: 13px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.share-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
}
.share-vol {
  margin-left: 8px;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-family: var(--font-ui);
  color: var(--text-body);
}
.share-mounts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.share-mount-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-family: var(--font-ui);
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 9999px;
  padding: 3px 9px;
}
.share-mount-pill button {
  background: none;
  border: none;
  color: var(--text-body);
  cursor: pointer;
  padding: 0;
}
.share-attach-row {
  display: flex;
  gap: 6px;
  align-items: center;
}
.share-attach-row select {
  flex: 1;
}
</style>
