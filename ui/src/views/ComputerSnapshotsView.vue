<template>
  <div class="snapshots-page" v-if="agent">
    <!-- Top Header -->
    <PageHeader
      :back-to="`/computer/${agent.id}`"
      back-title="Back to computer"
      :crumbs="[
        { label: 'Computers', to: '/dashboard' },
        { label: agent.name, to: `/computer/${agent.id}` },
        { label: 'Snapshots', icon: Layers01Icon },
      ]"
      :count="!loading ? `${snapshots.length} / 10` : null"
    >
      <template #actions>
        <button
          class="ui-circle-btn"
          @click="loadSnapshots"
          :disabled="loading || busy"
          title="Refresh"
          aria-label="Refresh snapshots"
        >
          <HugeiconsIcon
            :icon="Refresh01Icon"
            :size="14"
            :class="{ spinning: loading }"
          />
        </button>

        <button
          class="ui-pill-btn primary"
          @click="openCreateModal"
          :disabled="busy"
        >
          <HugeiconsIcon :icon="Add01Icon" :size="13" />
          <span>Create</span>
        </button>
      </template>
    </PageHeader>

    <!-- Table Wrapper -->
    <div class="snap-table-wrap">
      <!-- Loading -->
      <div v-if="loading" class="snap-state">
        <div class="snap-spinner"><span /><span /><span /></div>
        <span>Loading snapshots…</span>
      </div>

      <!-- Error -->
      <div v-else-if="error" class="snap-state snap-error">{{ error }}</div>

      <!-- Empty -->
      <div v-else-if="snapshots.length === 0" class="snap-state snap-empty">
        <p>No snapshots recorded yet for "{{ agent.name }}".</p>
        <button class="ui-pill-btn primary" @click="openCreateModal" :disabled="busy">
          <HugeiconsIcon :icon="Add01Icon" :size="13" />
          <span>Create first snapshot</span>
        </button>
      </div>

      <!-- Tabular Snapshot List -->
      <table v-else class="snap-table">
        <thead>
          <tr>
            <th class="col-num">#</th>
            <th class="col-id">ID</th>
            <th class="col-title">Title</th>
            <th class="col-kind">Type</th>
            <th class="col-scope">Scope</th>
            <th class="col-changes">Changes</th>
            <th class="col-created">Created</th>
            <th class="col-actions">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(snap, idx) in orderedSnapshots"
            :key="snap.id"
            class="row-clickable"
            @click="openPreview(snap)"
          >
            <td class="col-num">{{ idx + 1 }}</td>
            <td class="col-id">
              <span class="snap-id-pill">{{ snap.id }}</span>
            </td>
            <td class="col-title">
              <span class="snap-title-text">{{ snap.title || "snapshot" }}</span>
            </td>
            <td class="col-kind">
              <span class="kind-badge" :class="`kind-${snap.kind || 'manual'}`">
                {{ snap.kind || "manual" }}
              </span>
            </td>
            <td class="col-scope">
              <span
                class="scope-badge"
                :class="snap.scope === 'full-system' ? 'scope-full' : 'scope-files'"
              >
                {{ snap.scope === "full-system" ? "Full System" : "Files + Configs" }}
              </span>
            </td>
            <td class="col-changes">
              <span class="cell-mono">
                {{ snap.changes !== null && snap.changes !== undefined ? snap.changes : "—" }}
              </span>
            </td>
            <td class="col-created">{{ formatTs(snap.createdAt) }}</td>
            <td class="col-actions" @click.stop>
              <div class="action-group">
                <button
                  class="ui-pill-btn sm"
                  @click="openPreview(snap)"
                  :disabled="busy"
                  title="Quick preview"
                >
                  <HugeiconsIcon :icon="ViewIcon" :size="13" />
                  <span>Preview</span>
                </button>
                <button
                  class="ui-pill-btn sm action-restore"
                  @click="handleRestore(snap)"
                  :disabled="busy"
                  title="Restore to this snapshot"
                >
                  <HugeiconsIcon :icon="RotateLeft01Icon" :size="13" />
                  <span>{{ restoringId === snap.id ? "Restoring…" : "Restore" }}</span>
                </button>
                <button
                  class="ui-circle-btn sm danger"
                  @click="handleDelete(snap)"
                  :disabled="busy"
                  title="Delete snapshot"
                  aria-label="Delete snapshot"
                >
                  <HugeiconsIcon :icon="Delete01Icon" :size="13" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Create Snapshot Modal -->
    <Teleport to="body">
      <Transition name="snap-fade">
        <div
          v-if="showCreateModal"
          class="snap-modal-backdrop"
          @click.self="closeCreateModal"
        >
          <div class="snap-modal snap-create-modal" @keydown.esc="closeCreateModal">
            <div class="snap-modal-header">
              <div class="snap-modal-title-group">
                <HugeiconsIcon :icon="Layers01Icon" :size="16" />
                <span>Create Snapshot</span>
              </div>
              <button class="ui-circle-btn sm" @click="closeCreateModal" aria-label="Close">✕</button>
            </div>

            <form class="snap-modal-body" @submit.prevent="submitCreate">
              <div class="snap-field">
                <label class="snap-field-label" for="snap-title-input">
                  Title (optional)
                </label>
                <input
                  id="snap-title-input"
                  ref="titleInputRef"
                  v-model="createTitle"
                  class="snap-input"
                  placeholder="e.g. before-upgrade"
                  maxlength="80"
                  :disabled="creating"
                />
              </div>

              <label class="snap-checkbox-row">
                <input
                  type="checkbox"
                  v-model="createFullSystem"
                  :disabled="creating"
                />
                <div class="snap-checkbox-text">
                  <span class="snap-checkbox-title">Full system snapshot (/)</span>
                  <span class="snap-checkbox-sub">
                    Includes installed apt packages &amp; system libraries (slower). Leave
                    unchecked for fast Files + Configs (/root, /home, /etc, /opt, /usr/local).
                  </span>
                </div>
              </label>

              <p class="snap-cap-note">
                Up to 10 snapshots are kept per PC. Creating an 11th automatically removes the
                oldest snapshot.
              </p>

              <div class="snap-modal-footer">
                <button
                  type="button"
                  class="ui-pill-btn"
                  @click="closeCreateModal"
                  :disabled="creating"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  class="ui-pill-btn primary"
                  :disabled="creating"
                >
                  {{ creating ? "Creating…" : "Create Snapshot" }}
                </button>
              </div>
            </form>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- Quick Preview Modal -->
    <Teleport to="body">
      <Transition name="snap-fade">
        <div
          v-if="previewTarget"
          class="snap-modal-backdrop"
          @click.self="closePreview"
        >
          <div class="snap-modal snap-preview-modal" @keydown.esc="closePreview">
            <div class="snap-modal-header">
              <div class="snap-modal-title-group">
                <span class="snap-id-pill">{{ previewTarget.id }}</span>
                <span class="snap-preview-name">{{ previewTarget.title }}</span>
                <span
                  class="kind-badge"
                  :class="`kind-${previewTarget.kind || 'manual'}`"
                >
                  {{ previewTarget.kind || "manual" }}
                </span>
                <span
                  class="scope-badge"
                  :class="
                    previewTarget.scope === 'full-system' ? 'scope-full' : 'scope-files'
                  "
                >
                  {{
                    previewTarget.scope === "full-system"
                      ? "Full System"
                      : "Files + Configs"
                  }}
                </span>
              </div>
              <button class="ui-circle-btn sm" @click="closePreview" aria-label="Close">✕</button>
            </div>

            <div v-if="previewLoading" class="snap-state">
              <div class="snap-spinner"><span /><span /><span /></div>
              <span>Loading snapshot preview…</span>
            </div>

            <div v-else-if="previewError" class="snap-state snap-error">
              {{ previewError }}
            </div>

            <div v-else-if="previewData" class="snap-preview-body">
              <!-- Summary strip -->
              <div class="preview-meta-grid">
                <div class="preview-meta-item">
                  <span class="preview-meta-label">Created</span>
                  <span class="preview-meta-val">
                    {{ formatTs(previewData.snapshot.createdAt) }}
                  </span>
                </div>
                <div class="preview-meta-item">
                  <span class="preview-meta-label">Total Files</span>
                  <span class="preview-meta-val">
                    {{
                      previewData.stats
                        ? previewData.stats.totalFileCount.toLocaleString()
                        : "—"
                    }}
                  </span>
                </div>
                <div class="preview-meta-item">
                  <span class="preview-meta-label">Total Size</span>
                  <span class="preview-meta-val">
                    {{
                      previewData.stats
                        ? formatBytes(previewData.stats.totalSize)
                        : "—"
                    }}
                  </span>
                </div>
                <div class="preview-meta-item">
                  <span class="preview-meta-label">Paths</span>
                  <span class="preview-meta-val cell-mono">
                    {{ (previewData.snapshot.paths || []).join(", ") || "—" }}
                  </span>
                </div>
              </div>

              <!-- Diff Section -->
              <div class="preview-section">
                <div class="preview-section-head">
                  <span>
                    Changes
                    <template v-if="previewData.diff.previousId">
                      vs <code>{{ previewData.diff.previousId }}</code>
                    </template>
                  </span>
                  <div class="diff-counts" v-if="previewData.diff.previousId">
                    <span class="diff-pill diff-add">+{{ previewData.diff.added }}</span>
                    <span class="diff-pill diff-mod">~{{ previewData.diff.changed }}</span>
                    <span class="diff-pill diff-del">-{{ previewData.diff.removed }}</span>
                  </div>
                </div>

                <div v-if="!previewData.diff.previousId" class="preview-muted">
                  Baseline snapshot — no earlier snapshot to diff against.
                </div>
                <div
                  v-else-if="previewData.diff.entries.length === 0"
                  class="preview-muted"
                >
                  No file differences detected vs previous snapshot.
                </div>
                <div v-else class="preview-list">
                  <div
                    v-for="(entry, i) in previewData.diff.entries"
                    :key="i"
                    class="preview-diff-row"
                  >
                    <span
                      class="diff-mod-badge"
                      :class="{
                        'mod-add': entry.modifier === '+',
                        'mod-del': entry.modifier === '-',
                        'mod-chg': entry.modifier !== '+' && entry.modifier !== '-',
                      }"
                    >
                      {{ entry.modifier }}
                    </span>
                    <span class="cell-mono">{{ entry.path }}</span>
                  </div>
                  <div v-if="previewData.diff.truncated" class="preview-muted">
                    Showing first 150 changed entries…
                  </div>
                </div>
              </div>

              <!-- /root files preview -->
              <div class="preview-section">
                <div class="preview-section-head">
                  <span>/root Files</span>
                  <span class="preview-muted">
                    {{ previewData.rootFiles.length }} item{{
                      previewData.rootFiles.length === 1 ? "" : "s"
                    }}
                  </span>
                </div>

                <div
                  v-if="previewData.rootFiles.length === 0"
                  class="preview-muted"
                >
                  /root is empty in this snapshot.
                </div>
                <div v-else class="preview-list">
                  <div
                    v-for="(file, i) in previewData.rootFiles"
                    :key="i"
                    class="preview-file-row"
                  >
                    <span class="file-type-tag" :class="`ftype-${file.type}`">
                      {{ file.type === "dir" ? "DIR" : "FILE" }}
                    </span>
                    <span class="cell-mono file-path">{{ file.path }}</span>
                    <span class="file-mode">{{ file.mode }}</span>
                    <span class="file-size">
                      {{ file.type === "dir" ? "—" : formatBytes(file.size) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div class="snap-modal-footer preview-footer">
              <button class="ui-pill-btn" @click="closePreview">
                Close
              </button>
              <button
                class="ui-pill-btn primary"
                @click="restoreFromPreview"
                :disabled="busy"
              >
                <HugeiconsIcon :icon="RotateLeft01Icon" :size="13" />
                <span>Restore to this snapshot</span>
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>

  <!-- Container not found -->
  <div v-else class="snap-not-found">
    <p>Computer not found.</p>
    <button class="ui-pill-btn" @click="router.back()">Go back</button>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted } from "vue";
import { useRouter } from "vue-router";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useConfirm } from "../helpers/useConfirm.js";
import {
  fetchSnapshots,
  createSnapshotApi,
  restoreSnapshotApi,
  deleteSnapshotApi,
  previewSnapshotApi,
} from "../helpers/fleetApi.js";
import { HugeiconsIcon } from "@hugeicons/vue";
import PageHeader from "../components/PageHeader.vue";
import {
  Refresh01Icon,
  Add01Icon,
  ViewIcon,
  RotateLeft01Icon,
  Delete01Icon,
  Layers01Icon,
} from "@hugeicons/core-free-icons";

const props = defineProps({ id: String });
const router = useRouter();
const containerStore = useContainerStore();
const toastStore = useToastStore();
const { show: confirmDialog } = useConfirm();

const agent = computed(() => containerStore.getContainer(props.id));
const identifier = computed(
  () => agent.value?.name || agent.value?.containerId || props.id,
);

const snapshots = ref([]);
const loading = ref(false);
const error = ref("");
const creating = ref(false);
const restoringId = ref(null);
const deletingId = ref(null);

const busy = computed(
  () => creating.value || restoringId.value !== null || deletingId.value !== null,
);

// Show newest snapshots first for quick access
const orderedSnapshots = computed(() => snapshots.value.slice().reverse());

// Create modal state
const showCreateModal = ref(false);
const createTitle = ref("");
const createFullSystem = ref(false);
const titleInputRef = ref(null);

// Quick preview modal state
const previewTarget = ref(null);
const previewData = ref(null);
const previewLoading = ref(false);
const previewError = ref("");

async function loadSnapshots() {
  if (!agent.value) return;
  loading.value = true;
  error.value = "";
  try {
    const data = await fetchSnapshots(agent.value.hostname, identifier.value);
    snapshots.value = data.snapshots || [];
  } catch (err) {
    error.value = err.message || "Failed to load snapshots";
  } finally {
    loading.value = false;
  }
}

function openCreateModal() {
  createTitle.value = "";
  createFullSystem.value = false;
  showCreateModal.value = true;
  nextTick(() => titleInputRef.value?.focus());
}

function closeCreateModal() {
  if (creating.value) return;
  showCreateModal.value = false;
}

async function submitCreate() {
  if (!agent.value || creating.value) return;
  creating.value = true;
  const toastId = `toast-snap-create-${Date.now()}`;
  toastStore.add({
    id: toastId,
    title: `Creating snapshot for ${agent.value.name}…`,
    type: "pending",
    duration: null,
  });

  try {
    const res = await createSnapshotApi(agent.value.hostname, identifier.value, {
      title: createTitle.value.trim() || undefined,
      fullSystem: createFullSystem.value,
    });
    showCreateModal.value = false;
    toastStore.update(toastId, {
      title: `Snapshot ${res.snapshot?.id || ""} created`,
      subtitle: res.snapshot?.title || null,
      type: "success",
      duration: 3000,
    });
    await loadSnapshots();
  } catch (err) {
    toastStore.update(toastId, {
      title: "Snapshot creation failed",
      subtitle: err.message,
      type: "error",
      duration: 4500,
    });
  } finally {
    creating.value = false;
  }
}

async function handleRestore(snap) {
  if (!agent.value || busy.value) return;
  const ok = await confirmDialog({
    title: "Restore snapshot",
    message: `Restore "${agent.value.name}" to snapshot ${snap.id} (${snap.title})? A snapshot of the current state will be saved automatically before restarting the container.`,
    confirmLabel: "Restore",
    type: "warning",
  });
  if (!ok) return;

  restoringId.value = snap.id;
  const toastId = `toast-snap-restore-${snap.id}`;
  toastStore.add({
    id: toastId,
    title: `Restoring ${agent.value.name} to ${snap.id}…`,
    subtitle: "Saving current state and restarting container",
    type: "pending",
    duration: null,
  });

  try {
    const res = await restoreSnapshotApi(
      agent.value.hostname,
      identifier.value,
      snap.id,
    );
    toastStore.update(toastId, {
      title: `Restored to ${snap.id}`,
      subtitle: res.preRestoreSnapshot
        ? `Previous state saved as ${res.preRestoreSnapshot.id}`
        : null,
      type: "success",
      duration: 4000,
    });
    await loadSnapshots();
  } catch (err) {
    toastStore.update(toastId, {
      title: `Failed to restore ${snap.id}`,
      subtitle: err.message,
      type: "error",
      duration: 5000,
    });
  } finally {
    restoringId.value = null;
  }
}

async function handleDelete(snap) {
  if (!agent.value || busy.value) return;
  const ok = await confirmDialog({
    title: "Delete snapshot",
    message: `Snapshot ${snap.id} (${snap.title}) will be permanently deleted.`,
    confirmLabel: "Delete",
    type: "danger",
  });
  if (!ok) return;

  deletingId.value = snap.id;
  const toastId = `toast-snap-del-${snap.id}`;
  toastStore.add({
    id: toastId,
    title: `Deleting snapshot ${snap.id}…`,
    type: "pending",
    duration: null,
  });

  try {
    await deleteSnapshotApi(agent.value.hostname, identifier.value, snap.id);
    toastStore.update(toastId, {
      title: `Snapshot ${snap.id} deleted`,
      type: "success",
      duration: 2500,
    });
    if (previewTarget.value?.id === snap.id) {
      previewTarget.value = null;
      previewData.value = null;
    }
    await loadSnapshots();
  } catch (err) {
    toastStore.update(toastId, {
      title: `Failed to delete ${snap.id}`,
      subtitle: err.message,
      type: "error",
      duration: 4500,
    });
  } finally {
    deletingId.value = null;
  }
}

async function openPreview(snap) {
  if (!agent.value) return;
  previewTarget.value = snap;
  previewData.value = null;
  previewError.value = "";
  previewLoading.value = true;

  try {
    previewData.value = await previewSnapshotApi(
      agent.value.hostname,
      identifier.value,
      snap.id,
    );
  } catch (err) {
    previewError.value = err.message || "Failed to load snapshot preview";
  } finally {
    previewLoading.value = false;
  }
}

function closePreview() {
  previewTarget.value = null;
  previewData.value = null;
  previewError.value = "";
}

async function restoreFromPreview() {
  const snap = previewTarget.value;
  if (!snap) return;
  closePreview();
  await handleRestore(snap);
}

function formatTs(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 19);
}

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let val = bytes / 1024;
  let u = 0;
  while (val >= 1024 && u < units.length - 1) {
    val /= 1024;
    u++;
  }
  return `${val.toFixed(val >= 10 ? 1 : 2)} ${units[u]}`;
}

watch(agent, (val) => {
  if (val) loadSnapshots();
});

onMounted(() => {
  if (agent.value) loadSnapshots();
});
</script>

<style src="../assets/css/ComputerSnapshotsView.css"></style>
