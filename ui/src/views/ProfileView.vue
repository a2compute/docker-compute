<!--
  User Profile, Password Security, CLI API Keys, and Single Sign-On Sessions (`/profile`).
  Two-column settings workspace with pinned top bar, scroll-spy section rail,
  profile identity hero, password strength indicator, and developer access panels.
-->
<template>
  <div class="profile-page">
    <!-- Pinned Top Header -->
    <PageHeader
      back-to="/dashboard"
      back-title="Back to computers"
      :crumbs="[
        { label: 'Computers', to: '/dashboard' },
        { label: 'Account Settings', icon: UserCircleIcon },
      ]"
    >
      <template #actions>
        <button class="ui-pill-btn danger" @click="handleSignOut">
          <HugeiconsIcon :icon="Logout01Icon" :size="13" />
          <span>Sign Out</span>
        </button>
      </template>
    </PageHeader>

    <!-- Body Shell: Left Sidebar + Scrollable Account Workspace -->
    <div class="prof-body-shell">
      <FleetSidebar
        v-model:collapsed="isSidebarCollapsed"
        @new-computer="showNewComputerModal = true"
        @open-ws-settings="openWsSettings()"
        @open-ws-settings-tab="openWsSettingsTab"
      />

      <div ref="scrollContainer" class="prof-scroll">
      <div class="prof-shell">
        <!-- Sticky Left Navigation Rail -->
        <aside class="prof-rail">
          <div class="prof-rail-id">
            <div class="prof-rail-avatar">
              <img
                v-if="avatarSrc"
                :src="avatarSrc"
                alt="Avatar"
              />
              <span v-else>{{ initials }}</span>
              <span class="prof-online-dot" />
            </div>
            <div class="prof-rail-meta">
              <strong class="prof-rail-name">{{
                profileForm.displayName || authStore.principalName
              }}</strong>
              <span class="prof-rail-handle">@{{ authStore.username }}</span>
            </div>
          </div>

          <nav class="prof-nav" aria-label="Account sections">
            <span class="prof-nav-group">Account</span>
            <button
              v-for="item in NAV_ITEMS"
              :key="item.id"
              type="button"
              class="prof-nav-item"
              :class="{ active: activeTab === item.id }"
              @click="selectTab(item.id)"
            >
              <HugeiconsIcon :icon="item.icon" :size="15" class="prof-nav-icon" />
              <span>{{ item.label }}</span>
            </button>
          </nav>

          <div v-if="accountMeta.createdAt || accountMeta.lastLoginAt" class="prof-rail-stats">
            <div v-if="accountMeta.createdAt" class="prof-stat-row">
              <span class="prof-stat-label">Member since</span>
              <span class="prof-stat-val">{{ formatShortDate(accountMeta.createdAt) }}</span>
            </div>
            <div v-if="accountMeta.lastLoginAt" class="prof-stat-row">
              <span class="prof-stat-label">Last sign-in</span>
              <span class="prof-stat-val">{{ formatShortDate(accountMeta.lastLoginAt) }}</span>
            </div>
          </div>
        </aside>

        <!-- Main Content Column (renders only the active tab) -->
        <main class="prof-main">
          <!-- Profile Identity Hero & Form -->
          <section
            v-if="activeTab === 'profile'"
            class="prof-card prof-hero-card prof-tab-panel"
          >
            <div class="prof-cover">
              <div class="prof-cover-grid" />
            </div>

            <div class="prof-hero-top">
              <div class="prof-avatar-wrap">
                <button
                  type="button"
                  class="prof-avatar"
                  :disabled="uploadingAvatar"
                  @click="triggerAvatarPick"
                  title="Upload new profile photo"
                >
                  <img
                    v-if="avatarSrc"
                    :src="avatarSrc"
                    alt="Avatar"
                  />
                  <span v-else>{{ initials }}</span>
                  <span class="prof-avatar-overlay">
                    <HugeiconsIcon :icon="Camera01Icon" :size="18" />
                  </span>
                </button>
                <input
                  ref="avatarInput"
                  type="file"
                  accept="image/*"
                  class="prof-hidden-file"
                  @change="onAvatarUpload"
                />
              </div>

              <div class="prof-hero-identity">
                <div class="prof-hero-title-row">
                  <h1>{{ profileForm.displayName || authStore.principalName }}</h1>
                  <span class="prof-handle-pill">@{{ authStore.username }}</span>
                </div>
                <p class="prof-hero-sub">
                  {{ profileForm.email || "Personal identity shown in workspace activity and collaboration." }}
                </p>
              </div>

              <div class="prof-hero-btns">
                <button
                  type="button"
                  class="ui-pill-btn sm"
                  :disabled="uploadingAvatar"
                  @click="triggerAvatarPick"
                >
                  {{ uploadingAvatar ? "Uploading…" : "Change photo" }}
                </button>
                <button
                  v-if="profileForm.avatarUrl"
                  type="button"
                  class="ui-pill-btn sm danger"
                  :disabled="uploadingAvatar"
                  @click="removeAvatar"
                >
                  Remove
                </button>
              </div>
            </div>

            <div class="prof-divider" />

            <form class="prof-form prof-card-inner" @submit.prevent="saveProfile">
              <div class="prof-grid-2">
                <AuthField
                  v-model="profileForm.displayName"
                  label="Display Name"
                  placeholder="Your full name"
                  required
                />
                <AuthField
                  v-model="profileForm.email"
                  type="email"
                  label="Email Address"
                  placeholder="you@domain.com"
                  required
                />
              </div>

              <AuthField
                v-model="profileForm.bio"
                label="Bio"
                hint="Optional role, team, or agent notes"
                placeholder="AI systems engineer working on autonomous compute…"
                multiline
                :rows="3"
              />

              <div class="prof-card-footer">
                <div class="prof-status-slot">
                  <span v-if="profileMsg" class="prof-status prof-status-ok">
                    <HugeiconsIcon :icon="CheckmarkCircle01Icon" :size="14" />
                    {{ profileMsg }}
                  </span>
                  <span v-else-if="profileErr" class="prof-status prof-status-err">
                    <HugeiconsIcon :icon="AlertCircleIcon" :size="14" />
                    {{ profileErr }}
                  </span>
                  <span v-else-if="isProfileDirty" class="prof-dirty-note">
                    Unsaved changes
                  </span>
                </div>

                <div class="prof-footer-btns">
                  <button
                    v-if="isProfileDirty"
                    type="button"
                    class="ui-pill-btn"
                    :disabled="savingProfile"
                    @click="resetProfileForm"
                  >
                    Discard
                  </button>
                  <button
                    type="submit"
                    class="ui-pill-btn primary"
                    :disabled="savingProfile || !isProfileDirty"
                  >
                    {{ savingProfile ? "Saving…" : "Save Changes" }}
                  </button>
                </div>
              </div>
            </form>
          </section>

          <!-- Password & Security -->
          <section
            v-else-if="activeTab === 'security'"
            class="prof-card prof-tab-panel"
          >
            <div class="prof-section-head">
              <div class="prof-icon-tile tile-security">
                <HugeiconsIcon :icon="SecurityLockIcon" :size="17" />
              </div>
              <div class="prof-section-titles">
                <h2>Password &amp; Security</h2>
                <p>Manage your account password and protect active sessions.</p>
              </div>
            </div>

            <div class="prof-callout">
              <HugeiconsIcon :icon="Shield01Icon" :size="15" class="prof-callout-icon" />
              <span>
                Updating your password automatically signs out other active
                browser and CLI sessions for your security.
              </span>
            </div>

            <form class="prof-form" @submit.prevent="submitPasswordChange">
              <AuthField
                v-model="pwdForm.currentPassword"
                type="password"
                label="Current Password"
                placeholder="Enter current password"
                autocomplete="current-password"
                required
              />

              <div class="prof-grid-2">
                <AuthField
                  v-model="pwdForm.newPassword"
                  type="password"
                  label="New Password"
                  hint="Min. 8 characters"
                  placeholder="Create a strong password"
                  autocomplete="new-password"
                  required
                />
                <AuthField
                  v-model="pwdForm.confirmPassword"
                  type="password"
                  label="Confirm New Password"
                  placeholder="Re-enter new password"
                  autocomplete="new-password"
                  required
                />
              </div>

              <!-- Live Password Strength & Match Feedback -->
              <div v-if="pwdForm.newPassword" class="prof-strength-row">
                <div class="prof-strength-bars">
                  <span
                    v-for="idx in 4"
                    :key="idx"
                    class="prof-strength-seg"
                    :class="idx <= passwordStrength.score ? passwordStrength.cls : ''"
                  />
                </div>
                <span class="prof-strength-label" :class="passwordStrength.cls">
                  {{ passwordStrength.label }}
                </span>
                <span
                  v-if="pwdForm.confirmPassword"
                  class="prof-match-pill"
                  :class="
                    pwdForm.newPassword === pwdForm.confirmPassword
                      ? 'match-ok'
                      : 'match-err'
                  "
                >
                  {{
                    pwdForm.newPassword === pwdForm.confirmPassword
                      ? "Passwords match"
                      : "Passwords do not match"
                  }}
                </span>
              </div>

              <div class="prof-card-footer">
                <div class="prof-status-slot">
                  <span v-if="pwdMsg" class="prof-status prof-status-ok">
                    <HugeiconsIcon :icon="CheckmarkCircle01Icon" :size="14" />
                    {{ pwdMsg }}
                  </span>
                  <span v-else-if="pwdErr" class="prof-status prof-status-err">
                    <HugeiconsIcon :icon="AlertCircleIcon" :size="14" />
                    {{ pwdErr }}
                  </span>
                </div>

                <button
                  type="submit"
                  class="ui-pill-btn primary"
                  :disabled="savingPwd || !canSubmitPassword"
                >
                  {{ savingPwd ? "Updating…" : "Update Password" }}
                </button>
              </div>
            </form>
          </section>

          <!-- CLI & Programmatic API Keys -->
          <section
            v-else-if="activeTab === 'api-keys'"
            class="prof-card prof-tab-panel"
          >
            <div class="prof-section-head">
              <div class="prof-icon-tile tile-keys">
                <HugeiconsIcon :icon="Key01Icon" :size="17" />
              </div>
              <div class="prof-section-titles">
                <h2>CLI &amp; API Keys</h2>
                <p>
                  Generate scoped API keys (<code>a2c_pk_…</code>) for the
                  <code>a2compute</code> CLI and programmatic HTTP header auth
                  (<code>x-api-key</code> or <code>Authorization: Bearer</code>).
                </p>
              </div>
            </div>

            <ApiKeysPanel />
          </section>

          <!-- Single Sign-On Sessions -->
          <section
            v-else-if="activeTab === 'sso'"
            class="prof-card prof-tab-panel"
          >
            <div class="prof-section-head">
              <div class="prof-icon-tile tile-sso">
                <HugeiconsIcon :icon="LaptopIcon" :size="17" />
              </div>
              <div class="prof-section-titles">
                <h2>Single Sign-On Sessions</h2>
                <p>
                  Long-lived CLI sessions authorized from this browser. Used
                  automatically whenever no API key is configured in the CLI.
                </p>
              </div>
            </div>

            <SsoSessionsPanel />
          </section>
        </main>
      </div>
      </div>
    </div>

    <NewComputerModal
      v-if="authStore.isOwner"
      v-model="showNewComputerModal"
      @batch-start="onBatchStart"
    />
    <WorkspaceSettingsModal
      v-if="authStore.isOwner"
      v-model="showWsSettingsModal"
      :initial-tab="wsSettingsTab"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useSidebarStore } from "../stores/useSidebarStore.js";
import { changePasswordApi, fetchProfileApi } from "../helpers/fleetApi.js";
import { readImageFile, resolveAvatarUrl } from "../helpers/utils.js";
import AuthField from "../components/AuthField.vue";
import ApiKeysPanel from "../components/ApiKeysPanel.vue";
import SsoSessionsPanel from "../components/SsoSessionsPanel.vue";
import PageHeader from "../components/PageHeader.vue";
import FleetSidebar from "../components/FleetSidebar.vue";
import NewComputerModal from "../components/NewComputerModal.vue";
import WorkspaceSettingsModal from "../components/WorkspaceSettingsModal.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  AlertCircleIcon,
  Camera01Icon,
  CheckmarkCircle01Icon,
  Key01Icon,
  LaptopIcon,
  Logout01Icon,
  SecurityLockIcon,
  Shield01Icon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons";

const NAV_ITEMS = [
  { id: "profile", label: "Profile", icon: UserCircleIcon },
  { id: "security", label: "Password & Security", icon: SecurityLockIcon },
  { id: "api-keys", label: "CLI & API Keys", icon: Key01Icon },
  { id: "sso", label: "SSO Sessions", icon: LaptopIcon },
];
const VALID_TABS = new Set(NAV_ITEMS.map((item) => item.id));

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const toastStore = useToastStore();
const sidebarStore = useSidebarStore();

const isSidebarCollapsed = sidebarStore.isCollapsed;
const showNewComputerModal = ref(false);
const showWsSettingsModal = ref(false);
const wsSettingsTab = ref("workspace");

function openWsSettings(tab = "workspace") {
  wsSettingsTab.value = tab;
  showWsSettingsModal.value = true;
}

function openWsSettingsTab(tab) {
  openWsSettings(tab);
}

function onBatchStart({ total, name }) {
  toastStore.add({
    id: "creation-batch",
    title: name ? `Creating "${name}"` : "Creating computers",
    subtitle: `0 / ${total} ready`,
    type: "progress",
    duration: 5000,
  });
}

const scrollContainer = ref(null);
const initialTab = String(route.query.tab || "");
const activeTab = ref(VALID_TABS.has(initialTab) ? initialTab : "profile");
const avatarInput = ref(null);

const savingProfile = ref(false);
const uploadingAvatar = ref(false);
const profileMsg = ref("");
const profileErr = ref("");

const savingPwd = ref(false);
const pwdMsg = ref("");
const pwdErr = ref("");

const accountMeta = ref({
  createdAt: null,
  lastLoginAt: null,
});

const savedProfileSnapshot = ref({
  displayName: "",
  email: "",
  bio: "",
  avatarUrl: "",
});

const profileForm = ref({
  displayName: "",
  email: "",
  bio: "",
  avatarUrl: "",
});

const pwdForm = ref({
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
});

const initials = computed(() => {
  const src = profileForm.value.displayName || authStore.principalName || "U";
  const parts = src.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
});

const avatarSrc = computed(() => resolveAvatarUrl(profileForm.value.avatarUrl));

const isProfileDirty = computed(() => {
  const cur = profileForm.value;
  const orig = savedProfileSnapshot.value;
  return (
    cur.displayName !== orig.displayName ||
    cur.email !== orig.email ||
    cur.bio !== orig.bio ||
    cur.avatarUrl !== orig.avatarUrl
  );
});

const passwordStrength = computed(() => {
  const pw = pwdForm.value.newPassword || "";
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, label: "Weak", cls: "str-weak" };
  if (score === 2) return { score: 2, label: "Fair", cls: "str-fair" };
  if (score === 3) return { score: 3, label: "Good", cls: "str-good" };
  return { score: 4, label: "Strong", cls: "str-strong" };
});

const canSubmitPassword = computed(
  () =>
    pwdForm.value.currentPassword.length > 0 &&
    pwdForm.value.newPassword.length >= 8 &&
    pwdForm.value.newPassword === pwdForm.value.confirmPassword,
);

function selectTab(id) {
  if (!VALID_TABS.has(id)) return;
  activeTab.value = id;
  scrollContainer.value?.scrollTo({ top: 0 });
  if (route.query.tab !== id) {
    router.replace({ query: { ...route.query, tab: id } });
  }
}

watch(
  () => route.query.tab,
  (val) => {
    const next = String(val || "");
    if (VALID_TABS.has(next) && next !== activeTab.value) {
      activeTab.value = next;
    }
  },
);

onMounted(async () => {
  try {
    const res = await fetchProfileApi(null);
    const u = res.user;
    if (u) {
      const loaded = {
        displayName: u.displayName || "",
        email: u.email || "",
        bio: u.bio || "",
        avatarUrl: u.avatarUrl || "",
      };
      profileForm.value = { ...loaded };
      savedProfileSnapshot.value = { ...loaded };
      accountMeta.value = {
        createdAt: u.createdAt || null,
        lastLoginAt: u.lastLoginAt || null,
      };
    }
  } catch (err) {
    profileErr.value = err.message || "Could not load profile";
  }
});

function triggerAvatarPick() {
  avatarInput.value?.click();
}

async function onAvatarUpload(e) {
  const file = e.target.files?.[0];
  if (!file || uploadingAvatar.value) return;
  profileMsg.value = "";
  profileErr.value = "";
  uploadingAvatar.value = true;
  try {
    const dataUrl = await readImageFile(file);
    const updated = await authStore.updateAvatar(dataUrl);
    const nextAvatar = updated?.avatarUrl || "";
    profileForm.value.avatarUrl = nextAvatar;
    savedProfileSnapshot.value.avatarUrl = nextAvatar;
    profileMsg.value = "Profile photo updated.";
    setTimeout(() => {
      if (profileMsg.value === "Profile photo updated.") profileMsg.value = "";
    }, 3500);
  } catch (err) {
    profileErr.value = err.message || "Failed to upload avatar image";
  } finally {
    uploadingAvatar.value = false;
    e.target.value = "";
  }
}

async function removeAvatar() {
  if (uploadingAvatar.value) return;
  profileMsg.value = "";
  profileErr.value = "";
  uploadingAvatar.value = true;
  try {
    await authStore.updateAvatar(null);
    profileForm.value.avatarUrl = "";
    savedProfileSnapshot.value.avatarUrl = "";
    profileMsg.value = "Profile photo removed.";
    setTimeout(() => {
      if (profileMsg.value === "Profile photo removed.") profileMsg.value = "";
    }, 3500);
  } catch (err) {
    profileErr.value = err.message || "Failed to remove avatar image";
  } finally {
    uploadingAvatar.value = false;
  }
}

function resetProfileForm() {
  profileForm.value = { ...savedProfileSnapshot.value };
  profileMsg.value = "";
  profileErr.value = "";
}

async function saveProfile() {
  if (savingProfile.value || !isProfileDirty.value) return;
  savingProfile.value = true;
  profileMsg.value = "";
  profileErr.value = "";
  try {
    const payload = {
      displayName: profileForm.value.displayName.trim(),
      email: profileForm.value.email.trim(),
      bio: profileForm.value.bio.trim() || null,
      avatarUrl: profileForm.value.avatarUrl || null,
    };
    await authStore.updateProfile(payload);
    savedProfileSnapshot.value = {
      displayName: payload.displayName,
      email: payload.email,
      bio: payload.bio || "",
      avatarUrl: payload.avatarUrl || "",
    };
    profileForm.value = { ...savedProfileSnapshot.value };
    profileMsg.value = "Profile changes saved.";
    setTimeout(() => {
      if (profileMsg.value === "Profile changes saved.") profileMsg.value = "";
    }, 3500);
  } catch (err) {
    profileErr.value = err.message || "Failed to update profile";
  } finally {
    savingProfile.value = false;
  }
}

async function submitPasswordChange() {
  if (savingPwd.value) return;
  pwdMsg.value = "";
  pwdErr.value = "";
  if (pwdForm.value.newPassword !== pwdForm.value.confirmPassword) {
    pwdErr.value = "New passwords do not match.";
    return;
  }
  savingPwd.value = true;
  try {
    await changePasswordApi(null, {
      currentPassword: pwdForm.value.currentPassword,
      newPassword: pwdForm.value.newPassword,
    });
    pwdForm.value = {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    };
    pwdMsg.value = "Password updated and other sessions revoked.";
  } catch (err) {
    pwdErr.value = err.message || "Failed to update password";
  } finally {
    savingPwd.value = false;
  }
}

async function handleSignOut() {
  await authStore.logout();
  router.replace("/login");
}

function formatShortDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
</script>

<style src="../assets/css/ProfileView.css" scoped></style>
