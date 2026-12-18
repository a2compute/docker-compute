<template>
  <div class="invite-accept-page">
    <div class="invite-card">
      <div class="inv-head">
        <span class="inv-badge">PC Invitation</span>
        <h1 v-if="invite">Join "{{ invite.containerName }}"</h1>
        <h1 v-else>Invitation</h1>
      </div>

      <div v-if="loading" class="inv-state">Loading invitation details…</div>
      <div v-else-if="error" class="inv-state inv-err">{{ error }}</div>

      <div v-else-if="accepted" class="inv-accepted">
        <p class="inv-ok-banner">
          Access granted as <strong>{{ accepted.principal.name }}</strong> ({{ accepted.grant.role }}).
        </p>

        <div class="inv-field">
          <label>
            {{ signInBrowser ? "Session Key (saved to this browser)" : "Session Key (one-time)" }}
          </label>
          <div class="inv-copy-row">
            <input :value="accepted.sessionKey" readonly />
            <button @click="copy(accepted.sessionKey)">Copy</button>
          </div>
        </div>

        <div v-if="accepted.privateKey" class="inv-field">
          <label>Generated Ed25519 Private Key (save securely — shown once)</label>
          <textarea :value="accepted.privateKey" readonly rows="5" />
          <button class="inv-copy-btn" @click="copy(accepted.privateKey)">
            Copy Private Key
          </button>
        </div>

        <button v-if="signInBrowser" class="inv-primary" @click="openTargetPc">
          Open {{ accepted.grant.containerName }}
        </button>
        <button
          v-if="signInBrowser"
          class="inv-copy-btn"
          style="width: 100%; margin-top: 8px; padding: 8px"
          @click="switchBackToOwner"
        >
          Sign Out / Switch Account
        </button>
      </div>

      <form v-else-if="invite" class="inv-form" @submit.prevent="submitAccept">
        <div class="inv-meta">
          <div><span>PC</span><strong>{{ invite.containerName }}</strong></div>
          <div><span>Role</span><strong>{{ invite.role }}</strong></div>
          <div><span>Kind</span><strong>{{ invite.principalKind }}</strong></div>
          <div><span>Remaining Uses</span><strong>{{ invite.remainingUses }}</strong></div>
        </div>

        <div class="inv-perms">
          <span v-for="p in invite.permissions" :key="p" class="inv-perm-tag">{{ p }}</span>
        </div>

        <div class="inv-field">
          <label>Your Identity Name</label>
          <input
            v-model="name"
            required
            placeholder="e.g. alice or reviewer-agent"
          />
        </div>

        <div class="inv-field">
          <label>Public Key PEM (optional)</label>
          <textarea
            v-model="publicKey"
            rows="3"
            placeholder="Paste -----BEGIN PUBLIC KEY----- or auto-generate below"
          />
        </div>

        <label class="inv-check">
          <input type="checkbox" v-model="generateKeyPair" />
          <span>Generate a new Ed25519 keypair for me</span>
        </label>

        <label class="inv-check">
          <input type="checkbox" v-model="signInBrowser" />
          <span>Sign into this browser as this identity (uncheck if creating credentials for someone else)</span>
        </label>

        <button class="inv-primary" type="submit" :disabled="submitting">
          {{ submitting ? "Accepting…" : "Accept Invitation" }}
        </button>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import {
  acceptInviteApi,
  inspectInviteApi,
  setBrowserSessionToken,
} from "../helpers/fleetApi.js";
import { reconnect as wsReconnect } from "../helpers/wsClient.js";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useWorkspaceStore } from "../stores/useWorkspaceStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";

const props = defineProps({ token: String });
const router = useRouter();
const authStore = useAuthStore();
const workspaceStore = useWorkspaceStore();
const containerStore = useContainerStore();

const invite = ref(null);
const loading = ref(true);
const error = ref("");
const submitting = ref(false);
const accepted = ref(null);

const name = ref("");
const publicKey = ref("");
const generateKeyPair = ref(false);
const signInBrowser = ref(true);

onMounted(async () => {
  try {
    const res = await inspectInviteApi(null, props.token);
    invite.value = res.invite;
  } catch (err) {
    error.value = err.message || "Invitation unavailable";
  } finally {
    loading.value = false;
  }
});

async function submitAccept() {
  if (submitting.value) return;
  submitting.value = true;
  error.value = "";
  try {
    const res = await acceptInviteApi(null, props.token, {
      name: name.value.trim(),
      publicKey: publicKey.value.trim() || undefined,
      generateKeyPair: generateKeyPair.value,
    });
    if (signInBrowser.value) {
      setBrowserSessionToken(res.sessionKey);
      // Clear any cached owner workspaces/containers before syncing the scoped session
      workspaceStore.workspaces = [];
      workspaceStore.activeWorkspaceId = null;
      containerStore.containers = [];
      localStorage.removeItem("workspace");
      localStorage.removeItem("container");
      await authStore.refresh();
      await Promise.all([
        workspaceStore.fetchFromApi(),
        containerStore.fetchFromApi(),
      ]);
      wsReconnect();
    }
    accepted.value = res;
  } catch (err) {
    error.value = err.message || "Failed to accept invite";
  } finally {
    submitting.value = false;
  }
}

function copy(val) {
  navigator.clipboard?.writeText(val);
}

function openTargetPc() {
  const perms = accepted.value?.grant?.permissions || [];
  const targetId =
    accepted.value?.grant?.containerId || accepted.value?.grant?.containerName;
  const isViewOnly = !perms.includes("pc:gui") && !perms.includes("pc:exec");
  router.push(isViewOnly ? `/computer/${targetId}/view` : `/computer/${targetId}`);
}

async function switchBackToOwner() {
  await authStore.switchToOwnerSession();
  router.push("/login");
}
</script>

<style scoped>
.invite-accept-page {
  min-height: 100vh;
  background: var(--bg);
  color: var(--text-body);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  font-family: var(--font-sans);
  font-size: var(--text-size-base);
  line-height: var(--text-leading-base);
}
.invite-card {
  width: 100%;
  max-width: 480px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-card);
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.inv-badge {
  display: inline-block;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #818cf8;
  background: rgba(99, 102, 241, 0.14);
  padding: 2px 8px;
  border-radius: 4px;
}
.inv-head h1 {
  margin: 8px 0 0;
  font-size: var(--heading-size);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}
.inv-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  background: var(--bg-inset);
  border: 1px solid var(--card-border);
  border-radius: 8px;
  padding: 12px;
  font-size: 12px;
}
.inv-meta span { display: block; color: var(--muted); font-size: 10px; text-transform: uppercase; }
.inv-perms { display: flex; flex-wrap: wrap; gap: 4px; }
.inv-perm-tag {
  font-size: 10px; font-family: var(--font-ui);
  background: var(--bg-inset); border: 1px solid var(--border);
  padding: 2px 6px; border-radius: 4px; color: var(--text-secondary);
}
.inv-form, .inv-accepted { display: flex; flex-direction: column; gap: 12px; }
.inv-field { display: flex; flex-direction: column; gap: 5px; }
.inv-field label { font-size: var(--text-size-sm); line-height: var(--text-leading-sm); color: var(--text-body); }
.inv-field input, .inv-field textarea, .inv-copy-row input {
  background: var(--bg-inset); border: 1px solid var(--border); border-radius: var(--radius);
  color: var(--text-heading); padding: 8px 10px; font-family: inherit; font-size: var(--text-size-sm); line-height: var(--text-leading-sm); outline: none;
}
.inv-copy-row { display: flex; gap: 6px; }
.inv-copy-row input { flex: 1; font-family: var(--font-ui); }
.inv-copy-row button, .inv-copy-btn {
  background: var(--surface2); border: 1px solid var(--border); color: var(--text);
  border-radius: var(--radius); padding: 6px 12px; font-family: inherit; font-size: 12px; cursor: pointer;
}
.inv-check { display: flex; align-items: center; gap: 8px; font-size: var(--text-size-sm); line-height: var(--text-leading-sm); color: var(--text-body); }
.inv-primary {
  background: var(--primary); border: 1px solid var(--primary); color: #ffffff;
  border-radius: var(--radius); height: 36px; font-family: inherit; font-size: 13px; font-weight: 500; cursor: pointer;
}
.inv-ok-banner {
  margin: 0; padding: 10px 12px; border-radius: 8px;
  background: rgba(34, 197, 94, 0.12); border: 1px solid rgba(34, 197, 94, 0.3);
  color: #86efac; font-size: 12px;
}
.inv-state { color: var(--text-body); font-size: var(--text-size-sm); line-height: var(--text-leading-sm); }
.inv-err { color: #f87171; }
</style>
