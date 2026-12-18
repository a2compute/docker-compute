<!--
  Login & Account Registration page (`/login`).
  Split-screen Agent-to-Computer showcase on the left + clean focused auth
  card on the right, styled with the unified dashboard tokens (`variables.css`).
-->
<template>
  <div class="login-page">
    <!-- Left Showcase Panel -->
    <section class="login-stage" aria-label="A2Compute overview">
      <div class="stage-grid-bg" aria-hidden="true" />
      <div class="stage-glow" aria-hidden="true" />

      <header class="stage-top">
        <button
          type="button"
          class="stage-brand"
          @click="router.push('/')"
        >
          <img :src="a2Logo" alt="A2Compute" class="stage-brand-logo" />
          <span>A2Compute</span>
        </button>

        <div class="stage-top-links">
          <button type="button" class="stage-link" @click="router.push('/docs')">
            Docs
          </button>
          <button type="button" class="stage-link" @click="router.push('/')">
            Home
          </button>
        </div>
      </header>

      <div class="stage-center">
        <div class="stage-eyebrow">
          <span class="stage-eyebrow-dot" />
          <span>Agent-to-Computer Infrastructure</span>
        </div>

        <h2 class="stage-headline">
          Computers built for
          <span class="stage-headline-accent">AI agents.</span>
        </h2>

        <p class="stage-desc">
          Spin up isolated Linux desktops and terminals in seconds. Watch live
          over noVNC, automate with CLI or cron, and take over anytime.
        </p>

        <!-- Minimal Living Agent -> Computer Card -->
        <div class="stage-console">
          <div class="console-bar">
            <div class="console-dots" aria-hidden="true">
              <i /><i /><i />
            </div>
            <div class="console-route">
              <span class="console-node agent">agent-01</span>
              <span class="console-arrow">→</span>
              <span class="console-node pc">ubuntu-sandbox</span>
            </div>
            <span class="console-live">
              <i />
              running
            </span>
          </div>

          <div class="console-tabs">
            <button
              v-for="tab in DEMO_MODES"
              :key="tab.id"
              type="button"
              class="console-tab"
              :class="{ active: activeDemo === tab.id }"
              @click="selectDemo(tab.id)"
            >
              {{ tab.label }}
            </button>
          </div>

          <div class="console-screen">
            <!-- Animated Agent Cursor -->
            <div
              class="agent-cursor"
              :style="{
                transform: `translate(${cursorPos.x}px, ${cursorPos.y}px)`,
              }"
              aria-hidden="true"
            >
              <svg width="13" height="15" viewBox="0 0 13 15" fill="none">
                <path
                  d="M1 1L11.5 7.4L6.4 8.7L4.2 13.5L1 1Z"
                  fill="#818cf8"
                  stroke="#09090b"
                  stroke-width="1.2"
                  stroke-linejoin="round"
                />
              </svg>
              <span>Agent</span>
            </div>

            <div
              v-for="(line, idx) in visibleLines"
              :key="activeDemo + '-' + idx"
              class="console-line"
              :class="line.kind"
            >
              <span v-if="line.prompt" class="line-prompt">{{ line.prompt }}</span>
              <span class="line-text">{{ line.text }}</span>
            </div>
            <div class="console-line caret-line">
              <span class="line-prompt">$</span>
              <span class="console-caret" />
            </div>
          </div>

          <div class="console-footer">
            <span>noVNC Live Desktop</span>
            <span>·</span>
            <span>CLI &amp; Browser SSO</span>
            <span>·</span>
            <span>Snapshots &amp; Cron</span>
          </div>
        </div>
      </div>

      <footer class="stage-foot">
        <span>Tip: sign in from any terminal with</span>
        <code>a2compute login --sso</code>
      </footer>
    </section>

    <!-- Right Authentication Panel -->
    <section class="login-panel">
      <div class="panel-bg-grid" aria-hidden="true" />
      <!-- <div class="panel-glow" aria-hidden="true" /> -->

      <div class="login-card">
        <!-- Subtle top sheen + live session bar -->
        <!-- <div class="card-status-bar">
          <span class="card-status-pill" :class="{ register: mode === 'register' }">
            <i />
            <Transition name="auth-text" mode="out-in">
              <span :key="mode">{{ mode === "login" ? "Workspace Auth" : "New Isolated Account" }}</span>
            </Transition>
          </span>
          <span class="card-status-tag">
            <HugeiconsIcon :icon="Shield01Icon" :size="12" />
            <span>End-to-end local</span>
          </span>
        </div> -->

        <div
          class="login-brand"
          role="button"
          tabindex="0"
          title="Back to A2Compute home"
          @click="router.push('/')"
        >
          <div class="">
            <img :src="a2Logo" alt="A2Compute" class="login-logo-img" />
          </div>
          <Transition name="auth-text" mode="out-in">
            <div :key="mode" class="login-brand-copy">
              <h1>{{ mode === "login" ? "Sign in to A2Compute" : "Create your account" }}</h1>
              <p class="login-sub">
                {{
                  mode === "login"
                    ? "Access your workspaces, live desktops, and schedules"
                    : "Isolate your workspaces, PCs, schedules, and CLI keys"
                }}
              </p>
            </div>
          </Transition>
        </div>

        <div class="login-tabs" role="tablist">
          <div
            class="login-tab-indicator"
            :class="{ right: mode === 'register' }"
            aria-hidden="true"
          />
          <button
            type="button"
            role="tab"
            :aria-selected="mode === 'login'"
            class="login-tab"
            :class="{ active: mode === 'login' }"
            @click="switchMode('login')"
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="mode === 'register'"
            class="login-tab"
            :class="{ active: mode === 'register' }"
            @click="switchMode('register')"
          >
            Create Account
          </button>
        </div>

        <!-- <div v-if="!authStore.accountsExist && mode === 'login'" class="login-hint-banner">
          No accounts registered yet; switch to <strong>Create Account</strong> to set up your first account.
        </div> -->

        <div v-if="error" class="login-error">{{ error }}</div>

        <div ref="formStageRef" class="login-form-stage">
          <Transition
            :name="tabTransition"
            mode="out-in"
            @before-leave="onFormBeforeLeave"
            @enter="onFormEnter"
            @after-enter="onFormAfterEnter"
            @enter-cancelled="onFormAfterEnter"
          >
            <form v-if="mode === 'login'" key="login" class="login-form" @submit.prevent="submitLogin">
              <AuthField
                v-model="loginForm.identifier"
                label="Username or Email"
                placeholder="e.g. alice or alice@example.com"
                autocomplete="username"
                required
              />
              <AuthField
                v-model="loginForm.password"
                type="password"
                label="Password"
                placeholder="Enter your password"
                autocomplete="current-password"
                required
              />

              <button class="login-submit" type="submit" :disabled="submitting">
                <span>{{ submitting ? "Signing in…" : "Enter Dashboard" }}</span>
                <HugeiconsIcon
                  v-if="!submitting"
                  :icon="ArrowRight01Icon"
                  :size="15"
                  class="submit-arrow"
                />
              </button>
            </form>

            <form v-else key="register" class="login-form" @submit.prevent="submitRegister">
              <AuthField
                v-model="regForm.username"
                label="Username"
                hint="3–40 chars (a-z, 0-9, ., _, -)"
                placeholder="e.g. alice"
                autocomplete="username"
                required
              />
              <AuthField
                v-model="regForm.displayName"
                label="Display Name"
                placeholder="e.g. Alice"
                autocomplete="name"
              />
              <AuthField
                v-model="regForm.email"
                type="email"
                label="Email"
                placeholder="alice@example.com"
                autocomplete="email"
                required
              />
              <div class="pwd-wrap">
                <AuthField
                  v-model="regForm.password"
                  type="password"
                  label="Password"
                  hint="Min. 8 characters"
                  placeholder="Create a strong password"
                  autocomplete="new-password"
                  required
                />
                <div v-if="regForm.password" class="pwd-meter" aria-label="Password strength">
                  <div class="pwd-bars">
                    <span
                      v-for="n in 4"
                      :key="n"
                      class="pwd-bar"
                      :class="n <= passwordStrength.score ? passwordStrength.cls : ''"
                    />
                  </div>
                  <span class="pwd-label" :class="passwordStrength.cls">
                    {{ passwordStrength.label }}
                  </span>
                </div>
              </div>
              <AuthField
                v-model="regForm.confirmPassword"
                type="password"
                label="Confirm Password"
                placeholder="Repeat your password"
                autocomplete="new-password"
                required
              />

              <button class="login-submit" type="submit" :disabled="submitting">
                <span>{{ submitting ? "Creating Account…" : "Create Account" }}</span>
                <HugeiconsIcon
                  v-if="!submitting"
                  :icon="ArrowRight01Icon"
                  :size="15"
                  class="submit-arrow"
                />
              </button>
            </form>
          </Transition>
        </div>

        <!-- Quick CLI SSO copy strip -->
        <div class="cli-divider">
          <span>or authorize your terminal</span>
        </div>

        <button
          type="button"
          class="cli-sso-pill"
          title="Copy CLI browser SSO command"
          @click="copySsoCmd"
        >
          <span class="cli-sso-left">
            <HugeiconsIcon :icon="CommandLineIcon" :size="14" class="cli-sso-ico" />
            <code>a2compute login --sso</code>
          </span>
          <span class="cli-sso-copy" :class="{ copied: copiedSso }">
            <HugeiconsIcon :icon="copiedSso ? Tick01Icon : Copy01Icon" :size="13" />
            <span>{{ copiedSso ? "Copied" : "Copy" }}</span>
          </span>
        </button>

        <!-- <div class="login-back-row">
          <button type="button" class="login-back-link" @click="router.push('/')">
            ← Back to home
          </button>
          <span class="login-sep">·</span>
          <button type="button" class="login-back-link" @click="router.push('/docs')">
            Documentation
          </button>
        </div> -->
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "../stores/useAuthStore.js";
import AuthField from "../components/AuthField.vue";
import a2Logo from "../assets/images/logo.jpg";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  ArrowRight01Icon,
  CommandLineIcon,
  Copy01Icon,
  Tick01Icon,
} from "@hugeicons/core-free-icons";

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();

const mode = ref("login");
const tabTransition = ref("auth-slide-left");
const formStageRef = ref(null);
const submitting = ref(false);
const error = ref("");
const copiedSso = ref(false);

async function copySsoCmd() {
  try {
    await navigator.clipboard.writeText("a2compute login --sso");
  } catch {
    /* ignore */
  }
  copiedSso.value = true;
  setTimeout(() => {
    copiedSso.value = false;
  }, 1800);
}

const passwordStrength = computed(() => {
  const p = regForm.value.password || "";
  let score = 0;
  if (p.length >= 8) score++;
  if (p.length >= 12) score++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
  if (/[0-9]/.test(p) || /[^A-Za-z0-9]/.test(p)) score++;
  if (score <= 1) return { score: 1, label: "Weak", cls: "weak" };
  if (score === 2) return { score: 2, label: "Fair", cls: "fair" };
  if (score === 3) return { score: 3, label: "Good", cls: "good" };
  return { score: 4, label: "Strong", cls: "strong" };
});

const loginForm = ref({
  identifier: "",
  password: "",
});

const regForm = ref({
  username: "",
  displayName: "",
  email: "",
  password: "",
  confirmPassword: "",
});

// Subtle animated showcase preview (cycles calmly without distraction)
const DEMO_MODES = [
  {
    id: "gui",
    label: "GUI Control",
    lines: [
      { prompt: "$", text: "a2compute create --name sandbox --type desktop", kind: "cmd" },
      { text: "✓ Booted ubuntu-desktop (1280×800) in 1.8s", kind: "ok" },
      { prompt: "$", text: "a2compute click --name sandbox --x 420 --y 64", kind: "cmd" },
      { text: "● screenshot captured · ready for next action", kind: "info" },
    ],
  },
  {
    id: "cli",
    label: "CLI & SSO",
    lines: [
      { prompt: "$", text: "a2compute login --sso", kind: "cmd" },
      { text: "✓ Browser SSO approved · long-lived token saved", kind: "ok" },
      { prompt: "$", text: "a2compute bash --name sandbox --cmd \"pytest -q\"", kind: "cmd" },
      { text: "● 18 passed in 2.41s (exit 0)", kind: "info" },
    ],
  },
  {
    id: "cron",
    label: "Cron & Auto-Shutdown",
    lines: [
      { prompt: "$", text: "a2compute schedule create --name sandbox --cron \"0 9 * * 1-5\" --shutdown-after-code", kind: "cmd" },
      { text: "✓ Scheduled weekday job · next run 09:00", kind: "ok" },
      { text: "● Booted → ran report.py (exit 0) → stopped PC", kind: "info" },
    ],
  },
];

const activeDemo = ref("gui");
const stepIdx = ref(0);
let demoTimer = null;

const CURSOR_WAYPOINTS = [
  { x: 260, y: 24 },
  { x: 318, y: 74 },
  { x: 224, y: 108 },
  { x: 304, y: 42 },
];

const cursorPos = computed(() => CURSOR_WAYPOINTS[stepIdx.value % CURSOR_WAYPOINTS.length]);

const visibleLines = computed(() => {
  const current = DEMO_MODES.find((d) => d.id === activeDemo.value) || DEMO_MODES[0];
  return current.lines;
});

function selectDemo(id) {
  activeDemo.value = id;
  stepIdx.value = (stepIdx.value + 1) % CURSOR_WAYPOINTS.length;
}

function switchMode(next) {
  if (next === mode.value) return;
  tabTransition.value = next === "register" ? "auth-slide-left" : "auth-slide-right";
  mode.value = next;
  error.value = "";
}

function onFormBeforeLeave(el) {
  const stage = formStageRef.value;
  if (!stage) return;
  stage.style.height = `${el.offsetHeight}px`;
}

function onFormEnter(el) {
  const stage = formStageRef.value;
  if (!stage) return;
  void stage.offsetHeight;
  stage.style.height = `${el.offsetHeight}px`;
}

function onFormAfterEnter() {
  const stage = formStageRef.value;
  if (!stage) return;
  stage.style.height = "";
}

onMounted(async () => {
  demoTimer = setInterval(() => {
    stepIdx.value = (stepIdx.value + 1) % CURSOR_WAYPOINTS.length;
  }, 2800);

  if (!authStore.loaded) await authStore.refresh();
  if (authStore.authenticated) {
    router.replace(String(route.query.redirect || "/dashboard"));
    return;
  }
  if (!authStore.accountsExist) {
    mode.value = "register";
  }
});

onBeforeUnmount(() => {
  if (demoTimer) clearInterval(demoTimer);
});

async function submitLogin() {
  if (submitting.value) return;
  submitting.value = true;
  error.value = "";
  try {
    await authStore.login({
      identifier: loginForm.value.identifier.trim(),
      password: loginForm.value.password,
    });
    router.replace(String(route.query.redirect || "/dashboard"));
  } catch (err) {
    error.value = err.message || "Sign in failed";
  } finally {
    submitting.value = false;
  }
}

async function submitRegister() {
  if (submitting.value) return;
  error.value = "";
  if (regForm.value.password !== regForm.value.confirmPassword) {
    error.value = "Passwords do not match.";
    return;
  }
  submitting.value = true;
  try {
    await authStore.register({
      username: regForm.value.username.trim(),
      displayName: regForm.value.displayName.trim() || undefined,
      email: regForm.value.email.trim(),
      password: regForm.value.password,
    });
    router.replace(String(route.query.redirect || "/dashboard"));
  } catch (err) {
    error.value = err.message || "Registration failed";
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  background: var(--bg);
  color: var(--text-body);
  font-family: var(--font-sans);
  font-size: var(--text-size-base);
  line-height: var(--text-leading-base);
  display: grid;
  grid-template-columns: 1.12fr 1fr;
}

/* --- Left Showcase Stage --- */

.login-stage {
  position: relative;
  overflow: hidden;
  padding: 28px 44px 32px;
  border-right: 1px solid var(--card-border);
  background: var(--bg-chrome);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 28px;
}

.stage-grid-bg {
  position: absolute;
  inset: 0;
  background-image: radial-gradient(rgba(255, 255, 255, 0.06) 1px, transparent 1px);
  background-size: 24px 24px;
  mask-image: radial-gradient(ellipse 80% 75% at 45% 45%, #000 35%, transparent 100%);
  pointer-events: none;
}

.stage-glow {
  position: absolute;
  width: 460px;
  height: 460px;
  top: 18%;
  left: 10%;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(99, 102, 241, 0.14) 0%, rgba(16, 185, 129, 0.05) 45%, transparent 72%);
  filter: blur(24px);
  pointer-events: none;
}

.stage-top,
.stage-center,
.stage-foot {
  position: relative;
  z-index: 1;
}

.stage-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.stage-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  background: transparent;
  border: none;
  padding: 0;
  color: var(--text);
  font-family: inherit;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.02em;
  cursor: pointer;
}

.stage-brand-logo {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  object-fit: cover;
  border: 1px solid var(--border);
}

.stage-top-links {
  display: flex;
  align-items: center;
  gap: 14px;
}

.stage-link {
  background: transparent;
  border: none;
  color: var(--text-body);
  font-family: inherit;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: 500;
  cursor: pointer;
  padding: 4px 2px;
  transition: color 0.15s;
}

.stage-link:hover {
  color: var(--text);
}

.stage-center {
  max-width: 520px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin: auto 0;
}

.stage-eyebrow {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 11px;
  border-radius: 999px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  font-size: 11.5px;
  font-weight: 500;
  color: var(--text-secondary);
}

.stage-eyebrow-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.18);
}

.stage-headline {
  margin: 0;
  font-size: clamp(30px, 3.2vw, 42px);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  line-height: 1.1;
  color: var(--text-heading);
}

.stage-headline-accent {
  display: block;
  background: linear-gradient(120deg, #ededed 15%, #a5b4fc 65%, #34d399 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.stage-desc {
  margin: 0;
  font-size: var(--text-size-base);
  line-height: var(--text-leading-base);
  color: var(--text-body);
  max-width: 460px;
}

/* Living Agent -> Computer Preview Card */
.stage-console {
  margin-top: 6px;
  border-radius: 12px;
  border: 1px solid var(--card-border);
  background: rgba(17, 17, 19, 0.92);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
  overflow: hidden;
}

.console-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  background: var(--bg-inset);
  border-bottom: 1px solid var(--border-subtle);
}

.console-dots {
  display: flex;
  gap: 5px;
}

.console-dots i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--border);
  display: block;
}

.console-route {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-family: var(--font-ui);
  font-size: 11.5px;
}

.console-node.agent {
  color: #a5b4fc;
}

.console-arrow {
  color: var(--muted);
}

.console-node.pc {
  color: var(--text);
}

.console-live {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: var(--font-ui);
  font-size: 11px;
  color: #34d399;
}

.console-live i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #34d399;
  display: block;
  animation: login-pulse 2s ease-in-out infinite;
}

@keyframes login-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

.console-tabs {
  display: flex;
  gap: 4px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--card-bg);
}

.console-tab {
  background: transparent;
  border: 1px solid transparent;
  color: var(--muted);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  padding: 3px 9px;
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.14s, background 0.14s, border-color 0.14s;
}

.console-tab:hover {
  color: var(--text-secondary);
}

.console-tab.active {
  background: var(--surface2);
  border-color: var(--border);
  color: var(--text);
}

.console-screen {
  position: relative;
  padding: 14px 16px;
  min-height: 150px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-family: var(--font-ui);
  font-size: 12px;
  line-height: 1.5;
  overflow: hidden;
}

.agent-cursor {
  position: absolute;
  top: 0;
  left: 0;
  display: inline-flex;
  align-items: flex-start;
  gap: 4px;
  pointer-events: none;
  transition: transform 1.2s cubic-bezier(0.22, 1, 0.36, 1);
  z-index: 2;
}

.agent-cursor span {
  margin-top: 8px;
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 600;
  color: #fff;
  background: var(--primary);
  padding: 1px 7px;
  border-radius: 999px;
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.45);
}

.console-line {
  display: flex;
  gap: 7px;
  word-break: break-word;
}

.line-prompt {
  color: var(--muted);
  user-select: none;
}

.console-line.cmd .line-text {
  color: var(--text);
}

.console-line.ok .line-text {
  color: #34d399;
}

.console-line.info .line-text {
  color: #a5b4fc;
}

.caret-line {
  align-items: center;
}

.console-caret {
  width: 7px;
  height: 13px;
  background: var(--text-secondary);
  display: inline-block;
  animation: login-blink 1.1s steps(1) infinite;
}

@keyframes login-blink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

.console-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 9px 14px;
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-inset);
  font-size: 11.5px;
  color: var(--muted);
}

.stage-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--muted);
}

.stage-foot code {
  font-family: var(--font-ui);
  font-size: 11.5px;
  color: var(--text-secondary);
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  padding: 2px 8px;
  border-radius: 6px;
}

/* --- Right Auth Panel --- */

.login-panel {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 24px;
  background: var(--bg);
}

.panel-bg-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, rgba(255, 255, 255, 0.025) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255, 255, 255, 0.025) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(ellipse 70% 70% at 50% 45%, #000 10%, transparent 90%);
  pointer-events: none;
}

.panel-glow {
  position: absolute;
  width: 380px;
  height: 380px;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -55%);
  border-radius: 50%;
  background: radial-gradient(circle, rgba(99, 102, 241, 0.13) 0%, transparent 68%);
  filter: blur(28px);
  pointer-events: none;
}

.login-card {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 432px;
    /* background: rgba(17, 17, 19, 0.9); */
    /* backdrop-filter: blur(12px); */
    -webkit-backdrop-filter: blur(12px);
    /* border: 1px solid var(--card-border); */
    /* border-radius: 16px; */
    padding: 22px 26px 24px;
    /* box-shadow: 0 28px 70px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.06); */
    display: flex;
    flex-direction: column;
    gap: 17px;
}

/* .login-card::before {
  content: "";
  position: absolute;
  top: -1px;
  left: 24px;
  right: 24px;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(129, 140, 248, 0.55),
    rgba(52, 211, 153, 0.35),
    transparent
  );
  pointer-events: none;
} */

.card-status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-subtle);
}

.card-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--text-secondary);
}

.card-status-pill i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #818cf8;
  box-shadow: 0 0 0 3px rgba(129, 140, 248, 0.18);
  display: block;
  transition: background 0.25s ease, box-shadow 0.25s ease;
}

.card-status-pill.register i {
  background: #34d399;
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.18);
}

.card-status-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: var(--font-ui);
  font-size: 10.5px;
  color: var(--muted);
  background: var(--bg-inset);
  border: 1px solid var(--border-subtle);
  padding: 2px 8px;
  border-radius: 999px;
}

.login-brand {
  display: flex;
  align-items: center;
  gap: 14px;
  cursor: pointer;
}

.login-logo-ring {
  padding: 2px;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(129, 140, 248, 0.5), rgba(52, 211, 153, 0.25));
  flex-shrink: 0;
}

.login-logo-img {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  object-fit: cover;
  display: block;
}

.login-brand h1 {
  margin: 0;
  font-size: var(--heading-size);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

.login-sub {
  margin: 3px 0 0;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
}

.login-tabs {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: var(--bg-inset);
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--card-border);
}

.login-tab-indicator {
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 4px;
  width: calc(50% - 4px);
  border-radius: 7px;
  background: var(--surface2);
  border: 1px solid var(--border);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.32);
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
}

.login-tab-indicator.right {
  transform: translateX(100%);
}

.login-tab {
  position: relative;
  z-index: 1;
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-body);
  padding: 8px;
  border-radius: 7px;
  font-family: inherit;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: 500;
  cursor: pointer;
  transition: color 0.2s ease;
}

.login-tab:hover {
  color: var(--text-secondary);
}

.login-tab.active {
  color: var(--text);
}

.login-form-stage {
  margin: -2px -3px;
  overflow: hidden;
  transition: height 0.26s cubic-bezier(0.22, 1, 0.36, 1);
}

/* Directional slide + fade for auth forms */
.auth-slide-left-enter-active,
.auth-slide-right-enter-active {
  transition: opacity 0.22s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.auth-slide-left-leave-active,
.auth-slide-right-leave-active {
  transition: opacity 0.14s ease, transform 0.16s cubic-bezier(0.4, 0, 1, 1);
}

.auth-slide-left-enter-from {
  opacity: 0;
  transform: translateX(16px);
}

.auth-slide-left-leave-to {
  opacity: 0;
  transform: translateX(-14px);
}

.auth-slide-right-enter-from {
  opacity: 0;
  transform: translateX(-16px);
}

.auth-slide-right-leave-to {
  opacity: 0;
  transform: translateX(14px);
}

/* Gentle cross-fade for header & status text */
.auth-text-enter-active {
  transition: opacity 0.18s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.auth-text-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
}

.auth-text-enter-from {
  opacity: 0;
  transform: translateY(4px);
}

.auth-text-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
  .login-tab-indicator,
  .login-form-stage,
  .auth-slide-left-enter-active,
  .auth-slide-left-leave-active,
  .auth-slide-right-enter-active,
  .auth-slide-right-leave-active,
  .auth-text-enter-active,
  .auth-text-leave-active {
    transition: none !important;
  }
}

.login-hint-banner {
  background: rgba(99, 102, 241, 0.12);
  border: 1px solid rgba(99, 102, 241, 0.3);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12px;
  color: #c7d2fe;
}

.login-error {
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12px;
  color: #fca5a5;
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 13px;
  padding: 2px 3px;
}

.pwd-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pwd-meter {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pwd-bars {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
}

.pwd-bar {
  height: 3px;
  border-radius: 999px;
  background: var(--border);
  transition: background 0.18s;
}

.pwd-bar.weak { background: #f87171; }
.pwd-bar.fair { background: #fbbf24; }
.pwd-bar.good { background: #818cf8; }
.pwd-bar.strong { background: #34d399; }

.pwd-label {
  font-size: 11px;
  font-weight: 500;
  min-width: 40px;
  text-align: right;
}
.pwd-label.weak { color: #f87171; }
.pwd-label.fair { color: #fbbf24; }
.pwd-label.good { color: #a5b4fc; }
.pwd-label.strong { color: #34d399; }

.login-submit {
  margin-top: 4px;
  background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%);
  color: #fff;
  border: 1px solid rgba(165, 180, 252, 0.25);
  border-radius: 9px;
  padding: 10px 16px;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 550;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  box-shadow: 0 8px 22px rgba(79, 70, 229, 0.32);
  transition: filter 0.15s, transform 0.15s, box-shadow 0.15s;
}

.login-submit:hover:not(:disabled) {
  filter: brightness(1.08);
  box-shadow: 0 10px 26px rgba(99, 102, 241, 0.42);
}

.login-submit:hover:not(:disabled) .submit-arrow {
  transform: translateX(2px);
}

.submit-arrow {
  transition: transform 0.15s ease;
}

.login-submit:disabled {
  opacity: 0.6;
  cursor: wait;
}

.cli-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-size: 11.5px;
}

.cli-divider::before,
.cli-divider::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--border-subtle);
}

.cli-sso-pill {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 9px;
  border: 1px solid var(--card-border);
  background: var(--bg-inset);
  color: var(--text-secondary);
  font-family: inherit;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}

.cli-sso-pill:hover {
  border-color: var(--border2);
  background: var(--surface2);
}

.cli-sso-left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.cli-sso-ico {
  color: #818cf8;
  flex-shrink: 0;
}

.cli-sso-pill code {
  font-family: var(--font-ui);
  font-size: 12px;
  color: var(--text);
}

.cli-sso-copy {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--muted);
  flex-shrink: 0;
}

.cli-sso-copy.copied {
  color: #34d399;
}

.login-back-row {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  padding-top: 2px;
}

.login-sep {
  color: var(--text-faint);
  font-size: 12px;
}

.login-back-link {
  background: transparent;
  border: none;
  color: var(--text-body);
  font-family: inherit;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  cursor: pointer;
  padding: 2px 4px;
  transition: color 0.15s;
}

.login-back-link:hover {
  color: var(--text);
}

@media (max-width: 920px) {
  .login-page {
    grid-template-columns: 1fr;
  }
  .login-stage {
    display: none;
  }
}
</style>
