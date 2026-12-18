<!--
  CLI Browser Single Sign-On approval page (`/sso/approve?code=<requestId>`).
  Unauthenticated visitors are redirected by the router to `/login?redirect=...`
  and automatically returned here after signing in.
-->
<template>
  <div class="sso-page">
    <div class="sso-card">
      <div class="sso-brand">
        <!-- <span class="sso-pill">CLI Single Sign-On</span> -->
        <h1>Authorize CLI Sign-On</h1>
        <p class="sso-sub">
          Signed in as
          <strong>{{ authStore.principalName }}</strong>
          <span class="sso-user-handle">@{{ authStore.username }}</span>
        </p>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="sso-state">
        <div class="sso-spinner" />
        <p>Loading sign-on request…</p>
      </div>

      <!-- Error / Missing code -->
      <div v-else-if="error && !request" class="sso-state sso-state-err">
        <p class="sso-err-msg">{{ error }}</p>
        <div class="sso-footer-actions">
          <button type="button" class="primary ui-pill-btn" @click="router.push('/dashboard')">
            Go to Dashboard
          </button>
        </div>
      </div>

      <!-- Approved outcome -->
      <div v-else-if="outcome === 'approved'" class="sso-state sso-state-ok">
        <div class="sso-icon-ok">✓</div>
        <h2>CLI Sign-On Approved</h2>
        <p class="sso-outcome-desc">
          Your terminal has been authorized as
          <strong>{{ approvedSession?.name || sessionName }}</strong>
          ({{ approvedSession?.deviceType || request?.deviceType }}).
          You can close this tab and return to your CLI.
        </p>
        <div class="sso-footer-actions">
          <button
            type="button"
            class="ui-pill-btn"
            @click="router.push('/profile?tab=sso')"
          >
            Manage SSO Sessions
          </button>
          <button
            type="button"
            class="primary ui-pill-btn"
            @click="router.push('/dashboard')"
          >
            Open Dashboard
          </button>
        </div>
      </div>

      <!-- Denied outcome -->
      <div v-else-if="outcome === 'denied'" class="sso-state sso-state-err">
        <div class="sso-icon-err">✕</div>
        <h2>Sign-On Request Denied</h2>
        <p class="sso-outcome-desc">
          No token was issued. If you did not initiate this request, you can
          safely ignore it.
        </p>
        <div class="sso-footer-actions">
          <button type="button" class="ui-pill-btn" @click="router.push('/dashboard')">
            Return to Dashboard
          </button>
        </div>
      </div>

      <!-- Already expired / consumed / denied before load -->
      <div
        v-else-if="request && request.status !== 'pending'"
        class="sso-state sso-state-warn"
      >
        <h2>
          {{
            request.status === "expired"
              ? "Sign-On Request Expired"
              : request.status === "denied"
                ? "Sign-On Request Denied"
                : "Sign-On Already Completed"
          }}
        </h2>
        <p class="sso-outcome-desc">
          {{
            request.status === "expired"
              ? "This authorization link has expired. Run `a2compute login --sso` again to start a new request."
              : request.status === "denied"
                ? "This sign-on request was previously denied."
                : "This sign-on request has already been approved and completed."
          }}
        </p>
        <div class="sso-footer-actions">
          <button type="button" class="ui-pill-btn" @click="router.push('/profile')">
            View Profile &amp; Sessions
          </button>
          <button type="button" class="primary ui-pill-btn" @click="router.push('/dashboard')">
            Go to Dashboard
          </button>
        </div>
      </div>

      <!-- Pending approval form -->
      <form v-else-if="request" class="sso-form" @submit.prevent="approve">
        <div class="sso-code-box">
          <span class="sso-code-label">Verification Code</span>
          <code class="sso-code-value">{{ request.userCode }}</code>
          <span class="sso-code-hint">
            Confirm this code matches the one displayed in your terminal.
          </span>
        </div>

        <div class="sso-meta-grid">
          <div class="sso-meta-item">
            <span class="sso-meta-label">Device Type</span>
            <span class="sso-device-badge">{{ request.deviceType }}</span>
          </div>
          <div class="sso-meta-item">
            <span class="sso-meta-label">Token Lifetime</span>
            <span class="sso-meta-val">Long-lived (1 year)</span>
          </div>
        </div>

        <label class="sso-field">
          <span class="sso-field-label">Session Name</span>
          <input
            v-model="sessionName"
            type="text"
            class="sso-input"
            maxlength="80"
            placeholder="e.g. Work Laptop CLI"
            required
          />
          <span class="sso-field-hint">
            Shown in your Profile under Single Sign-On Sessions so you can
            identify or revoke it anytime.
          </span>
        </label>

        <div v-if="error" class="sso-err-banner">{{ error }}</div>

        <div class="sso-actions">
          <button
            type="button"
            class="ui-pill-btn"
            :disabled="submitting"
            @click="deny"
          >
            Deny
          </button>
          <button
            type="submit"
            class="primary ui-pill-btn"
            :disabled="submitting || !sessionName.trim()"
          >
            {{ submitting ? "Approving…" : "Approve Sign-On" }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "../stores/useAuthStore.js";
import {
  approveSsoRequestApi,
  denySsoRequestApi,
  fetchSsoRequestApi,
} from "../helpers/fleetApi.js";

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const loading = ref(true);
const submitting = ref(false);
const error = ref("");
const request = ref(null);
const sessionName = ref("");
const outcome = ref("");
const approvedSession = ref(null);

async function loadRequest() {
  const code = String(route.query.code || "").trim();
  if (!code) {
    loading.value = false;
    error.value =
      "Missing SSO authorization code. Run `a2compute login --sso` from your terminal to generate a valid sign-on link.";
    return;
  }

  loading.value = true;
  error.value = "";
  try {
    const res = await fetchSsoRequestApi(null, code);
    request.value = res.request;
    sessionName.value = res.request?.sessionName || "CLI Session";
  } catch (err) {
    error.value = err.message || "Could not load SSO sign-on request.";
  } finally {
    loading.value = false;
  }
}

async function approve() {
  if (!request.value || submitting.value) return;
  submitting.value = true;
  error.value = "";
  try {
    const res = await approveSsoRequestApi(null, request.value.id, {
      name: sessionName.value.trim(),
    });
    approvedSession.value = res.session || null;
    outcome.value = "approved";
  } catch (err) {
    error.value = err.message || "Failed to approve sign-on.";
  } finally {
    submitting.value = false;
  }
}

async function deny() {
  if (!request.value || submitting.value) return;
  submitting.value = true;
  error.value = "";
  try {
    await denySsoRequestApi(null, request.value.id);
    outcome.value = "denied";
  } catch (err) {
    error.value = err.message || "Failed to deny sign-on.";
  } finally {
    submitting.value = false;
  }
}

onMounted(loadRequest);
</script>

<style scoped>
.sso-page {
  min-height: 100vh;
  background: var(--bg);
  color: var(--text-body);
  font-family: var(--font-sans);
  font-size: var(--text-size-base);
  line-height: var(--text-leading-base);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.sso-card {
  width: 100%;
  max-width: 460px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-card);
  padding: 28px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.sso-brand {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sso-pill {
  align-self: flex-start;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(99, 102, 241, 0.16);
  color: #a5b4fc;
  border: 1px solid rgba(99, 102, 241, 0.3);
}

.sso-brand h1 {
  margin: 4px 0 0;
  font-size: var(--heading-size);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

.sso-sub {
  margin: 0;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
}

.sso-user-handle {
  margin-left: 6px;
  color: #818cf8;
}

.sso-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 12px;
  padding: 16px 6px;
}

.sso-state h2 {
  margin: 0;
  font-size: var(--heading-size);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

.sso-outcome-desc {
  margin: 0;
  font-size: var(--text-size-sm);
  color: var(--text-body);
  line-height: var(--text-leading-sm);
}

.sso-spinner {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 3px solid var(--border);
  border-top-color: var(--primary);
  animation: sso-spin 0.8s linear infinite;
}

@keyframes sso-spin {
  to {
    transform: rotate(360deg);
  }
}

.sso-icon-ok {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(16, 185, 129, 0.15);
  border: 1px solid rgba(16, 185, 129, 0.4);
  color: #34d399;
  font-size: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.sso-icon-err {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(239, 68, 68, 0.15);
  border: 1px solid rgba(239, 68, 68, 0.4);
  color: #f87171;
  font-size: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.sso-err-msg {
  color: #fca5a5;
  font-size: 13px;
  margin: 0;
  line-height: 1.5;
}

.sso-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.sso-code-box {
  background: var(--bg-inset);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  padding: 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  text-align: center;
}

.sso-code-label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-secondary);
}

.sso-code-value {
  font-family: var(--font-ui);
  font-size: 26px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: #fde68a;
}

.sso-code-hint {
  font-size: 11px;
  color: var(--muted);
}

.sso-meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.sso-meta-item {
  background: var(--bg-inset);
  border: 1px solid var(--card-border);
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sso-meta-label {
  font-size: 11px;
  color: var(--muted);
}

.sso-meta-val {
  font-size: 13px;
  color: var(--text);
  font-weight: 500;
}

.sso-device-badge {
  align-self: flex-start;
  font-size: 12px;
  font-weight: 500;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.14);
  color: #7dd3fc;
}

.sso-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sso-field-label {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: 500;
  color: var(--text-body);
}

.sso-input {
  background: var(--bg-inset);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 12px;
  color: var(--text-heading);
  font-family: inherit;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  outline: none;
}

.sso-input:focus {
  border-color: var(--primary);
}

.sso-field-hint {
  font-size: 11px;
  color: var(--muted);
}

.sso-err-banner {
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.35);
  color: #fca5a5;
  border-radius: 8px;
  padding: 9px 12px;
  font-size: 12px;
}

.sso-actions,
.sso-footer-actions {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  margin-top: 4px;
}
</style>
