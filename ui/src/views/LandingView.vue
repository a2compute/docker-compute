<!--
  Interactive Public Landing Page (`/`).
  Inspired by clean monochrome agent-infrastructure landing pages, built using
  the unified dashboard CSS design tokens (`variables.css`).
-->
<template>
  <div class="lp-page">
    <!-- Sticky Top Navigation -->
    <header class="lp-nav">
      <div class="lp-nav-inner">
        <div class="lp-nav-left">
          <a href="#top" class="lp-brand">
            <img :src="a2Logo" alt="A2Compute" class="lp-brand-logo" />
            <span class="lp-brand-name">A2Compute</span>
          </a>

          <nav class="lp-nav-links" aria-label="Primary">
            <a href="#features" class="lp-nav-link">Features</a>
            <a href="#architecture" class="lp-nav-link">Architecture</a>
            <a href="#open-source" class="lp-nav-link">Open Source</a>
            <a href="/docs" class="lp-nav-link" @click.prevent="router.push('/docs')">Docs</a>
          </nav>
        </div>

        <div class="lp-nav-right">
          <a
            :href="GITHUB_URL"
            target="_blank"
            rel="noopener noreferrer"
            class="lp-nav-github"
            aria-label="A2Compute on GitHub"
          >
            <svg
              class="lp-gh-icon"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                d="M12 0.5C5.37 0.5 0 5.87 0 12.5c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58 0-.29-.01-1.05-.02-2.06-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.33-1.76-1.33-1.76-1.09-.74.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.49 1 .11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.63-5.48 5.92.43.37.81 1.1.81 2.22 0 1.61-.01 2.9-.01 3.29 0 .32.22.7.83.58C20.57 22.3 24 17.8 24 12.5 24 5.87 18.63 0.5 12 0.5z"
              />
            </svg>
            <span>GitHub</span>
          </a>

          <button
            v-if="authStore.authenticated"
            type="button"
            class="lp-nav-signin"
            @click="router.push('/profile')"
          >
            {{ authStore.hasAccount ? "@" + authStore.username : authStore.principalName }}
          </button>
          <button
            v-else
            type="button"
            class="lp-nav-signin"
            @click="router.push('/login')"
          >
            Sign in
          </button>

          <button
            type="button"
            class="lp-nav-cta"
            @click="goDashboard"
          >
            Dashboard
          </button>
        </div>
      </div>
    </header>

    <main id="top" class="lp-main">
      <!-- Hero Section -->
      <section class="lp-hero">
        <a
          :href="GITHUB_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="lp-badge"
        >
          <span class="lp-badge-dot" />
          <span>Free &amp; Open Source · Self-Hosted</span>
        </a>

        <h1 class="lp-hero-title">Computers for Agents</h1>

        <p class="lp-hero-sub">
          Linux desktops and terminals your agents use like a person would.
          <br />
          Instant sandboxes, ready in seconds. Control via GUI, CLI, or API.
        </p>

        <div class="lp-hero-actions">
          <button
            type="button"
            class="lp-btn-white"
            @click="copyAgentPrompt"
          >
            <span class="lp-btn-dots" aria-hidden="true">
              <i style="background: #f59e0b" />
              <i style="background: #00e5a0" />
            </span>
            <span>{{ copiedPrompt ? "Copied prompt!" : "Copy prompt" }}</span>
          </button>

          <button
            type="button"
            class="lp-btn-dark"
            @click="goDashboard"
          >
            <span>Open Dashboard</span>
            <HugeiconsIcon :icon="ArrowRight01Icon" :size="14" />
          </button>
        </div>

        <p class="lp-hero-caption">
          Paste it into Claude Code or Codex. It signs you in with SSO and starts a computer.
        </p>
      </section>

      <!-- Interactive Live Desktop Simulator -->
      <section class="lp-sim-section">
        <LandingDesktopSim @launch="goDashboard" />
      </section>

      <!-- Compatible Ecosystem Strip -->
      <section class="lp-logos-strip" aria-label="Works with">
        <div class="lp-logos-row">
          <span v-for="name in ECOSYSTEM" :key="name" class="lp-eco-item">
            {{ name }}
          </span>
        </div>
      </section>

      <!-- Section: Built for computer use (3x2 grid) -->
      <section id="features" class="lp-section">
        <h2 class="lp-section-title">Built for computer use</h2>

        <div class="lp-grid-6">
          <div v-for="card in CORE_FEATURES" :key="card.title" class="lp-feat-cell">
            <div class="lp-feat-icon">
              <HugeiconsIcon :icon="card.icon" :size="18" />
            </div>
            <h3>{{ card.title }}</h3>
            <p>{{ card.desc }}</p>
          </div>
        </div>
      </section>

      <!-- Section: The hard parts, built in (4-column schematic matrix) -->
      <section id="architecture" class="lp-section">
        <h2 class="lp-section-title">The hard parts, built in</h2>

        <div class="lp-arch-matrix">
          <!-- Column 1: Security -->
          <div class="lp-arch-col">
            <div class="lp-arch-head">
              <span class="lp-arch-col-label">Security</span>
              <svg class="lp-schematic" viewBox="0 0 220 96" aria-hidden="true">
                <rect x="28" y="20" width="64" height="56" rx="2" stroke="currentColor" stroke-width="1" fill="none" />
                <line x1="28" y1="32" x2="92" y2="32" stroke="currentColor" stroke-width="1" opacity="0.5" />
                <rect x="128" y="20" width="64" height="56" rx="2" stroke="currentColor" stroke-width="1" fill="none" />
                <line x1="128" y1="32" x2="192" y2="32" stroke="currentColor" stroke-width="1" opacity="0.5" />
                <line x1="110" y1="12" x2="110" y2="84" stroke="currentColor" stroke-width="1" stroke-dasharray="3 4" opacity="0.55" />
              </svg>
            </div>
            <div v-for="item in ARCH_COLS.security" :key="item.title" class="lp-arch-cell">
              <h4>{{ item.title }}</h4>
              <p>{{ item.desc }}</p>
            </div>
          </div>

          <!-- Column 2: Network -->
          <div class="lp-arch-col">
            <div class="lp-arch-head">
              <span class="lp-arch-col-label">Network</span>
              <svg class="lp-schematic" viewBox="0 0 220 96" aria-hidden="true">
                <rect x="20" y="34" width="38" height="28" rx="2" stroke="currentColor" stroke-width="1" fill="none" />
                <rect x="162" y="34" width="38" height="28" rx="2" stroke="currentColor" stroke-width="1" fill="none" />
                <line x1="58" y1="48" x2="162" y2="48" stroke="currentColor" stroke-width="1" stroke-dasharray="2 3" opacity="0.7" />
                <circle cx="88" cy="48" r="2.5" fill="currentColor" />
                <circle cx="110" cy="48" r="2.5" fill="currentColor" opacity="0.7" />
                <circle cx="132" cy="48" r="2.5" fill="currentColor" opacity="0.45" />
              </svg>
            </div>
            <div v-for="item in ARCH_COLS.network" :key="item.title" class="lp-arch-cell">
              <h4>{{ item.title }}</h4>
              <p>{{ item.desc }}</p>
            </div>
          </div>

          <!-- Column 3: Lifecycle -->
          <div class="lp-arch-col">
            <div class="lp-arch-head">
              <span class="lp-arch-col-label">Lifecycle</span>
              <svg class="lp-schematic" viewBox="0 0 220 96" aria-hidden="true">
                <circle cx="110" cy="48" r="24" stroke="currentColor" stroke-width="1" fill="none" opacity="0.85" />
                <path d="M110 24 A24 24 0 0 1 134 48" stroke="#ededed" stroke-width="1.5" fill="none" />
                <polygon points="104,40 104,56 118,48" fill="none" stroke="currentColor" stroke-width="1" />
              </svg>
            </div>
            <div v-for="item in ARCH_COLS.lifecycle" :key="item.title" class="lp-arch-cell">
              <h4>{{ item.title }}</h4>
              <p>{{ item.desc }}</p>
            </div>
          </div>

          <!-- Column 4: Fleet -->
          <div class="lp-arch-col">
            <div class="lp-arch-head">
              <span class="lp-arch-col-label">Fleet</span>
              <svg class="lp-schematic" viewBox="0 0 220 96" aria-hidden="true">
                <rect x="24" y="20" width="172" height="14" rx="2" stroke="currentColor" stroke-width="1" fill="none" />
                <rect x="24" y="41" width="172" height="14" rx="2" stroke="currentColor" stroke-width="1" fill="none" />
                <rect x="24" y="62" width="172" height="14" rx="2" stroke="currentColor" stroke-width="1" fill="none" />
                <circle cx="34" cy="27" r="2" fill="currentColor" />
                <circle cx="34" cy="48" r="2" fill="currentColor" />
                <circle cx="34" cy="69" r="2" fill="currentColor" />
                <circle cx="184" cy="27" r="2.2" fill="#00e5a0" />
                <circle cx="184" cy="48" r="2.2" fill="#00e5a0" />
                <circle cx="184" cy="69" r="2.2" fill="currentColor" opacity="0.45" />
              </svg>
            </div>
            <div v-for="item in ARCH_COLS.fleet" :key="item.title" class="lp-arch-cell">
              <h4>{{ item.title }}</h4>
              <p>{{ item.desc }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- Section: Free & Open Source -->
      <section id="open-source" class="lp-section">
        <div class="lp-oss-head">
          <div class="lp-oss-heading">
            <span class="lp-oss-eyebrow">Open Source · MIT License</span>
            <h2 class="lp-section-title">Free &amp; open source, built to self-host</h2>
          </div>
          <p class="lp-oss-lead">
            A2Compute is completely free and open source — no pricing plans, no per-hour billing,
            and no vendor lock-in. Self-host isolated Linux desktops and terminals on your own
            hardware with Docker and Node.js.
          </p>
        </div>

        <div class="lp-oss-grid">
          <div v-for="pillar in OPEN_SOURCE_PILLARS" :key="pillar.title" class="lp-oss-card">
            <h3>{{ pillar.title }}</h3>
            <p>{{ pillar.desc }}</p>
          </div>
        </div>

        <div class="lp-oss-bar">
          <div class="lp-oss-cmd">
            <span class="lp-oss-prompt">$</span>
            <code>{{ CLONE_CMD }}</code>
          </div>
          <div class="lp-oss-bar-actions">
            <button type="button" class="lp-btn-dark lp-btn-sm" @click="copyCloneCmd">
              {{ copiedClone ? "Copied!" : "Copy clone command" }}
            </button>
            <a
              :href="GITHUB_URL"
              target="_blank"
              rel="noopener noreferrer"
              class="lp-btn-white lp-btn-sm"
            >
              <svg
                class="lp-gh-icon"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  d="M12 0.5C5.37 0.5 0 5.87 0 12.5c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58 0-.29-.01-1.05-.02-2.06-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.33-1.76-1.33-1.76-1.09-.74.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.49 1 .11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.63-5.48 5.92.43.37.81 1.1.81 2.22 0 1.61-.01 2.9-.01 3.29 0 .32.22.7.83.58C20.57 22.3 24 17.8 24 12.5 24 5.87 18.63 0.5 12 0.5z"
                />
              </svg>
              <span>View on GitHub</span>
              <HugeiconsIcon :icon="ArrowRight01Icon" :size="13" />
            </a>
          </div>
        </div>
      </section>

      <!-- Section: Particle Typography CTA -->
      <section class="lp-section lp-cta-wrap">
        <LandingParticleCta
          :copied="copiedPrompt"
          @launch="goDashboard"
          @copy-prompt="copyAgentPrompt"
        />
      </section>
    </main>

    <!-- Footer -->
    <footer class="lp-footer">
      <div class="lp-footer-inner">
        <div class="lp-footer-brand">
          <img :src="a2Logo" alt="A2Compute" class="lp-brand-logo sm" />
          <span>A2Compute</span>
        </div>
        <div class="lp-footer-links">
          <button type="button" @click="router.push('/docs')">Docs</button>
          <button type="button" @click="goDashboard">Dashboard</button>
          <button type="button" @click="router.push('/login')">Sign in</button>
          <a href="#features">Features</a>
          <a href="#open-source">Open Source</a>
          <a
            :href="GITHUB_URL"
            target="_blank"
            rel="noopener noreferrer"
            class="lp-footer-gh"
          >
            <svg
              class="lp-gh-icon sm"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                d="M12 0.5C5.37 0.5 0 5.87 0 12.5c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58 0-.29-.01-1.05-.02-2.06-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.33-1.76-1.33-1.76-1.09-.74.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.49 1 .11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.63-5.48 5.92.43.37.81 1.1.81 2.22 0 1.61-.01 2.9-.01 3.29 0 .32.22.7.83.58C20.57 22.3 24 17.8 24 12.5 24 5.87 18.63 0.5 12 0.5z"
              />
            </svg>
            <span>GitHub</span>
          </a>
        </div>
        <span class="lp-footer-copy">© {{ year }} A2Compute · MIT Open Source</span>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "../stores/useAuthStore.js";
import LandingDesktopSim from "../components/LandingDesktopSim.vue";
import LandingParticleCta from "../components/LandingParticleCta.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  ArrowRight01Icon,
  Clock01Icon,
  CodeIcon,
  ComputerIcon,
  Cursor01Icon,
  FlashIcon,
  SparklesIcon,
} from "@hugeicons/core-free-icons";
import a2Logo from "../assets/images/logo.png";

const router = useRouter();
const authStore = useAuthStore();

const GITHUB_URL = "https://github.com/a2compute/docker-compute";
const CLONE_CMD = "git clone https://github.com/a2compute/docker-compute.git";

const copiedPrompt = ref(false);
const copiedClone = ref(false);
const year = new Date().getFullYear();

const AGENT_PROMPT =
  "Set up A2Compute CLI for me: run `a2compute login --sso` to sign in via my browser, then run `a2compute create --name agent-01 --type desktop` and `a2compute list` to confirm the computer is running.";

const ECOSYSTEM = [
  "Claude Code",
  "OpenAI Codex",
  "Gemini",
  "Docker",
  "noVNC",
  "Model Context Protocol",
  "A2Compute CLI",
];

const CORE_FEATURES = [
  {
    icon: ComputerIcon,
    title: "Linux Desktop & Terminal",
    desc: "Full Ubuntu GUI desktops and headless shell boxes under one unified API.",
  },
  {
    icon: FlashIcon,
    title: "Boots in seconds",
    desc: "A clean isolated desktop ready before your agent makes its first step.",
  },
  {
    icon: Clock01Icon,
    title: "Runs until you stop it",
    desc: "No arbitrary execution timeouts. Pause, resume, or snapshot anytime.",
  },
  {
    icon: SparklesIcon,
    title: "Any model",
    desc: "Claude, OpenAI, Gemini, or your own custom computer-use agent loop.",
  },
  {
    icon: CodeIcon,
    title: "CLI, REST API & WebSockets",
    desc: "Interactive terminal CLI with browser SSO, scoped API keys, and live fleet events.",
  },
  {
    icon: Cursor01Icon,
    title: "Use it live",
    desc: "Click, type, and take over the live browser screen alongside your agent anytime.",
  },
];

const ARCH_COLS = {
  security: [
    {
      title: "Isolated sandboxes",
      desc: "Every computer runs in its own isolated container with dedicated filesystem and display.",
    },
    {
      title: "Browser SSO & API keys",
      desc: "Authenticate the CLI with one browser click or generate revocable long-lived keys.",
    },
    {
      title: "Scoped permissions",
      desc: "Granular IAM controls for GUI control, exec, snapshots, lifecycle, and view-only access.",
    },
    {
      title: "Roles & invite links",
      desc: "Invite teammates or external agents to collaborate on specific PCs with one link.",
    },
  ],
  network: [
    {
      title: "Virtual networks",
      desc: "Create private Docker bridge networks and attach or isolate computers visually.",
    },
    {
      title: "Per-computer IPv4",
      desc: "Each sandbox gets a clean internal address for multi-agent service communication.",
    },
    {
      title: "Live noVNC streaming",
      desc: "Low-latency interactive desktop stream directly in your browser with zero plugins.",
    },
    {
      title: "Real-time event bus",
      desc: "Instant WebSocket updates when computers boot, stop, snapshot, or get deleted.",
    },
  ],
  lifecycle: [
    {
      title: "Snapshots & restore",
      desc: "Capture full container checkpoints and roll back cleanly after risky agent runs.",
    },
    {
      title: "Clone & fork",
      desc: "Duplicate a configured sandbox into parallel workers without rebuilding from scratch.",
    },
    {
      title: "Start, stop & pause",
      desc: "Full lifecycle controls from the dashboard UI, REST API, or `a2compute` CLI.",
    },
    {
      title: "Action history",
      desc: "Inspect full audit logs, command runs, and timeline trails per computer.",
    },
  ],
  fleet: [
    {
      title: "Multi-workspace fleet",
      desc: "Organize computers across dedicated workspaces with custom icons and settings.",
    },
    {
      title: "Collab shared fleet",
      desc: "Accept invites via the inbox or CLI and access owned + collab PCs side by side.",
    },
    {
      title: "Usage & analytics",
      desc: "Live CPU, memory, and activity graphs per computer to spot bottlenecks fast.",
    },
    {
      title: "Interactive CLI",
      desc: "Color-rich tables, spinners, SSO sessions, and fleet controls right in your terminal.",
    },
  ],
};

const OPEN_SOURCE_PILLARS = [
  {
    title: "Self-hosted & free",
    desc: "Run as many Linux desktops and terminals as your hardware supports. Zero monthly fees, zero usage limits, and full ownership of your data.",
  },
  {
    title: "Full stack on GitHub",
    desc: "The Node.js control plane, Vue 3 web dashboard, interactive CLI, and Ubuntu Docker images are open to inspect, fork, and customize.",
  },
  {
    title: "Built with the community",
    desc: "Follow setup guides in the README, customize container images for your agent workflows, open issues, and contribute PRs on GitHub.",
  },
];

function goDashboard() {
  router.push(authStore.authenticated ? "/dashboard" : "/login?redirect=/dashboard");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  }
}

async function copyAgentPrompt() {
  await copyText(AGENT_PROMPT);
  copiedPrompt.value = true;
  setTimeout(() => {
    copiedPrompt.value = false;
  }, 2200);
}

async function copyCloneCmd() {
  await copyText(CLONE_CMD);
  copiedClone.value = true;
  setTimeout(() => {
    copiedClone.value = false;
  }, 2200);
}
</script>

<style scoped>
.lp-page {
  min-height: 100vh;
  background: var(--bg);
  color: var(--text-body);
  font-family: var(--font-sans);
  font-size: var(--text-size-base);
  line-height: var(--text-leading-base);
  overflow-x: hidden;
  scroll-behavior: smooth;
}

/* --- Sticky Top Navbar --- */
.lp-nav {
  position: sticky;
  top: 0;
  z-index: 90;
  background: rgba(13, 13, 14, 0.86);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border-subtle);
}

.lp-nav-inner {
  max-width: 1120px;
  margin: 0 auto;
  height: 58px;
  padding: 0 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.lp-nav-left {
  display: flex;
  align-items: center;
  gap: 28px;
}

.lp-brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  text-decoration: none;
  color: var(--text);
}

.lp-brand-logo {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid var(--border);
}

.lp-brand-logo.sm {
  width: 20px;
  height: 20px;
}

.lp-brand-name {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.lp-nav-links {
  display: flex;
  align-items: center;
  gap: 20px;
}

.lp-nav-link {
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
  text-decoration: none;
  transition: color 0.14s;
}

.lp-nav-link:hover {
  color: var(--text);
}

.lp-nav-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.lp-nav-github {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
  padding: 6px 10px;
  border-radius: 6px;
  text-decoration: none;
  transition: color 0.14s, background 0.14s;
}

.lp-nav-github:hover {
  color: var(--text);
  background: var(--surface2);
}

.lp-gh-icon {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}

.lp-gh-icon.sm {
  width: 13px;
  height: 13px;
}

.lp-nav-signin {
  background: transparent;
  border: none;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  padding: 6px 10px;
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.14s, background 0.14s;
}

.lp-nav-signin:hover {
  color: var(--text);
  background: var(--surface2);
}

.lp-nav-cta {
  background: #ffffff;
  color: #0b0b0c;
  border: none;
  border-radius: 7px;
  padding: 7px 14px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s;
}

.lp-nav-cta:hover {
  background: #e4e4e7;
}

/* --- Main Container --- */
.lp-main {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0 24px;
}

/* --- Hero --- */
.lp-hero {
  padding: 76px 0 46px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.lp-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  padding: 5px 12px;
  border-radius: 999px;
  margin-bottom: 22px;
  text-decoration: none;
  transition: border-color 0.14s, color 0.14s;
}

.lp-badge:hover {
  border-color: var(--border2);
  color: var(--text);
}

.lp-badge-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
}

.lp-hero-title {
  margin: 0;
  font-size: clamp(38px, 6.2vw, 66px);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  line-height: 1.05;
  color: var(--text-heading);
}

.lp-hero-sub {
  margin: 20px 0 0;
  max-width: 560px;
  font-size: var(--text-size-base);
  line-height: var(--text-leading-base);
  color: var(--text-body);
}

.lp-hero-actions {
  margin-top: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
}

.lp-btn-white {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: #ffffff;
  color: #0b0b0c;
  border: 1px solid #ffffff;
  border-radius: 7px;
  padding: 10px 18px;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  transition: background 0.14s;
}

.lp-btn-white:hover {
  background: #e4e4e7;
}

.lp-btn-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.lp-btn-dots i {
  display: block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.lp-btn-dark {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: var(--card-bg);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 7px;
  padding: 10px 18px;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.14s, border-color 0.14s;
}

.lp-btn-dark:hover {
  background: var(--surface2);
  border-color: var(--border2);
}

.lp-btn-sm {
  padding: 8px 14px;
  font-size: 12.5px;
}

.lp-hero-caption {
  margin: 14px 0 0;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
}

/* --- Desktop Sim Section --- */
.lp-sim-section {
  padding-bottom: 42px;
}

/* --- Ecosystem Strip --- */
.lp-logos-strip {
  padding: 18px 0 72px;
}

.lp-logos-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px 40px;
  flex-wrap: wrap;
}

.lp-eco-item {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--text-faint);
  transition: color 0.16s;
}

.lp-eco-item:hover {
  color: var(--text-secondary);
}

/* --- Sections Common --- */
.lp-section {
  padding: 64px 0;
}

.lp-section-title {
  margin: 0 0 28px;
  font-size: var(--heading-size);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

/* --- 6-Cell Feature Matrix --- */
.lp-grid-6 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-top: 1px solid var(--card-border);
  border-left: 1px solid var(--card-border);
  background: var(--bg-chrome);
}

.lp-feat-cell {
  padding: 28px 26px;
  border-right: 1px solid var(--card-border);
  border-bottom: 1px solid var(--card-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: background 0.16s;
}

.lp-feat-cell:hover {
  background: var(--card-bg);
}

.lp-feat-icon {
  color: var(--text-secondary);
  margin-bottom: 6px;
}

.lp-feat-cell h3 {
  margin: 0;
  font-size: var(--text-size-base);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

.lp-feat-cell p {
  margin: 0;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
}

/* --- 4-Column Architecture Matrix --- */
.lp-arch-matrix {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--card-border);
  border-left: 1px solid var(--card-border);
  background: var(--bg-chrome);
}

.lp-arch-col {
  display: flex;
  flex-direction: column;
}

.lp-arch-head {
  padding: 16px 18px 18px;
  border-right: 1px solid var(--card-border);
  border-bottom: 1px solid var(--card-border);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.lp-arch-col-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
}

.lp-schematic {
  width: 100%;
  height: 88px;
  color: var(--muted);
}

.lp-arch-cell {
  flex: 1;
  padding: 20px 18px;
  border-right: 1px solid var(--card-border);
  border-bottom: 1px solid var(--card-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: background 0.14s;
}

.lp-arch-cell:hover {
  background: var(--card-bg);
}

.lp-arch-cell h4 {
  margin: 0;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

.lp-arch-cell p {
  margin: 0;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
}

/* --- Open Source Section --- */
.lp-oss-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
  margin-bottom: 28px;
}

.lp-oss-heading {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lp-oss-heading .lp-section-title {
  margin: 0;
}

.lp-oss-eyebrow {
  font-size: 12px;
  font-weight: 500;
  color: var(--accent);
  letter-spacing: 0.02em;
}

.lp-oss-lead {
  margin: 0;
  max-width: 480px;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
}

.lp-oss-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.lp-oss-card {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-card);
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: border-color 0.16s;
}

.lp-oss-card:hover {
  border-color: var(--border2);
}

.lp-oss-card h3 {
  margin: 0;
  font-size: var(--text-size-base);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  color: var(--text-heading);
}

.lp-oss-card p {
  margin: 0;
  font-size: var(--text-size-sm);
  line-height: var(--text-leading-sm);
  color: var(--text-body);
}

.lp-oss-bar {
  margin-top: 16px;
  background: var(--bg-chrome);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-card);
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.lp-oss-cmd {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-family: var(--font-mono, "IBM Plex Mono", ui-monospace, monospace);
  font-size: 13px;
  color: var(--text);
  overflow-x: auto;
  max-width: 100%;
}

.lp-oss-prompt {
  color: var(--accent);
  user-select: none;
}

.lp-oss-cmd code {
  font-family: inherit;
  white-space: nowrap;
}

.lp-oss-bar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.lp-cta-wrap {
  padding-top: 28px;
  padding-bottom: 84px;
}

/* --- Footer --- */
.lp-footer {
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-chrome);
}

.lp-footer-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.lp-footer-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}

.lp-footer-links {
  display: flex;
  align-items: center;
  gap: 18px;
}

.lp-footer-links a,
.lp-footer-links button {
  background: transparent;
  border: none;
  padding: 0;
  color: var(--muted);
  font-family: inherit;
  font-size: 12.5px;
  text-decoration: none;
  cursor: pointer;
}

.lp-footer-links a:hover,
.lp-footer-links button:hover {
  color: var(--text);
}

.lp-footer-gh {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.lp-footer-copy {
  font-size: 12px;
  color: var(--text-faint);
}

/* --- Responsive --- */
@media (max-width: 960px) {
  .lp-grid-6 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .lp-arch-matrix {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .lp-oss-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .lp-nav-links {
    display: none;
  }
  .lp-grid-6,
  .lp-arch-matrix {
    grid-template-columns: 1fr;
  }
  .lp-hero {
    padding: 52px 0 34px;
  }
}
</style>
