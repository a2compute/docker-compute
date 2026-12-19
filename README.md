<p align="center">
  <img src="ui/src/assets/images/logo.png" alt="A2Compute" width="110" />
</p>

<h1 align="center">A2Compute (Docker Compute)</h1>

<p align="center">
  <em>Isolated Linux desktops and terminal sandboxes for AI agents — powered by Docker, noVNC, and ttyd.</em>
</p>

<p align="center">
  <a href="https://github.com/a2compute/docker-compute/actions/workflows/ci.yml">
    <img src="https://github.com/a2compute/docker-compute/actions/workflows/ci.yml/badge.svg" alt="CI" />
  </a>
  <img src="https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen" alt="Node.js >= 18" />
  <img src="https://img.shields.io/badge/docker-required-2496ED?logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License" />
</p>

---

**Source Code**: [https://github.com/a2compute/docker-compute](https://github.com/a2compute/docker-compute)  
**Built-in Docs Portal**: `http://localhost:3737/docs` (bundled inside the Vue dashboard)  
**Postman Collection**: [`docs/postman/`](docs/postman/README.md) (106 endpoints, 296 captured examples)

---

A2Compute spins up browser-accessible Ubuntu desktops and headless terminal boxes that AI agents and humans can control simultaneously via **GUI automation**, **CLI**, **REST API**, or **WebSockets**.

<p align="center">
  <img src="project-screens/Dashboard.png" alt="A2Compute Fleet Dashboard" width="100%" />
</p>

## Key Features

- **Instant Linux sandboxes**: Launch full Ubuntu XFCE4 desktops (`--type desktop`) with noVNC + audio, or lightweight headless boxes (`--type terminal`) with `ttyd`.
- **Dual human + agent control**: Watch your agent work live in the dashboard, take over mouse/keyboard at any moment, or attach via interactive SSH and `tmux`.
- **Computer Use API**: Capture screenshots, click, drag, scroll, type, press hotkeys, and execute Bash, Python, or Node.js inside running containers.
- **Snapshots & cloning**: Checkpoint container filesystems with Restic (manual + automatic daily backups), roll back safely, and clone configured environments.
- **Multi-agent IAM & collaboration**: Share PCs with teammates or subagents using 4 RBAC roles (11 granular scopes), one-time invite links, advisory resource locks, and real-time notifications.
- **Private networks, shares & cron schedules**: Connect containers across isolated Docker networks, mount persistent shared folders, and schedule cron/interval tasks with automatic start and shutdown.
- **Hardened & tested**: Shell-free Docker execution (`execFile`/`spawn` argument arrays), authenticated HTTP/SSE/WebSocket endpoints (including proxied VNC and audio streams), scoped event broadcasts, strict TypeScript API, ESLint, and 64 automated tests across all 4 workspaces.

## Requirements

- **Node.js** `>= 18.0.0` — [Download Node.js](https://nodejs.org/en/download)
- **Docker** (Docker Desktop on Windows/macOS, or Docker Engine on Linux) — [Install Docker](https://www.docker.com/products/docker-desktop/)

> See the built-in [Initial Setup Guide](ui/src/content/docs/getting-started/initial-setup.md) for step-by-step Windows, macOS, and Linux installation instructions.

## Quickstart

### 1. Clone, install, and link the CLI

```bash
git clone https://github.com/a2compute/docker-compute.git
cd docker-compute
npm install
npm link
```

### 2. Build the Ubuntu Docker images

Build the Ubuntu images before launching your first computer *(Ubuntu images are production-ready; the Alpine image in `docker/noVNC-alpine/` is still a work in progress)*.

```bash
# macOS / Linux / Git Bash
npm run build:docker
```

```powershell
# Windows PowerShell
docker build -t a2compute-desktop  -f docker/noVNC-ubuntu/Dockerfile.desktop  docker/noVNC-ubuntu
docker build -t a2compute-terminal -f docker/noVNC-ubuntu/Dockerfile.terminal docker/noVNC-ubuntu
```

### 3. Start A2Compute & sign in

```bash
a2compute app start     # starts API (:3813) and Dashboard (:3737) in the background
a2compute login --sso   # opens browser approval and saves a long-lived CLI token
```

Open **[http://localhost:3737](http://localhost:3737)** to create your account and view the dashboard.

### 4. Launch and control your first computer

```bash
# Create an Ubuntu desktop computer
a2compute create --name agent-box --type desktop --width 1280 --height 800

# Run shell commands and capture a screenshot
a2compute bash       --name agent-box --cmd "uname -a && ls -la /root"
a2compute screenshot --name agent-box

# Drive the GUI
a2compute click --name agent-box --x 500 --y 320
a2compute type  --name agent-box --text "hello from an AI agent"
a2compute key   --name agent-box --key Return
```

## Product Tour

### Live Desktop & Side-by-Side Terminal

Every desktop container streams an interactive Ubuntu XFCE4 session over noVNC alongside an authenticated `ttyd` / xterm.js terminal, clipboard sync, audio controls, and scheduled task toggles.

<p align="center">
  <img src="project-screens/ComputerScreen.png" alt="Live Ubuntu Desktop and Side-by-Side Terminal" width="100%" />
</p>

### Multi-Agent Collaboration & RBAC

Invite teammates or AI subagents with scoped roles (`owner`, `operator`, `contributor`, `viewer`), generate one-time share links, and coordinate GUI access with advisory resource locks.

<p align="center">
  <img src="project-screens/Collaboration.png" alt="Access Control and Multi-Agent Collaboration" width="100%" />
</p>

```bash
a2compute invite-create --name agent-box --role operator --expires 24
a2compute lock-acquire  --name agent-box --resource gui --ttl 60
```

### Browser SSO & Scoped API Keys

Sign in from any terminal via browser SSO (`a2compute login --sso`) or mint expiring `a2c_pk_...` API keys directly from **Account Settings → CLI & API Keys** for CI pipelines and headless agents.

<p align="center">
  <img src="project-screens/ApiKeys.png" alt="Account Settings and CLI API Keys" width="100%" />
</p>

```bash
a2compute config --apikey a2c_pk_your_key_here
a2compute whoami
```

### Short Video Walkthroughs

| Feature | Video | What It Covers |
| --- | --- | --- |
| **Private Docker Networks** | [Watch `Network.mp4`](project-screens/Network.mp4) | Creating isolated bridge networks and connecting multiple computers together |
| **PC History & Audit Trail** | [Watch `PcHistory.mp4`](project-screens/PcHistory.mp4) | Inspecting per-computer command/action history, telemetry, and activity logs |

## REST API & SDK Examples

All API endpoints are served on `http://localhost:3813` and accept `Authorization: Bearer <token>` or `x-api-key: <a2c_pk_...>`.

```bash
# List your computers
curl -H "x-api-key: a2c_pk_your_key" http://localhost:3813/api/containers

# Execute Python inside a computer via the Computer Use API
curl -X POST http://localhost:3813/api/v1/computers/agent-box/python \
  -H "x-api-key: a2c_pk_your_key" \
  -H "Content-Type: application/json" \
  -d '{"code": "import platform; print(platform.platform())"}'
```

Or drive containers directly from Node.js using the bundled programmatic SDK:

```js
const { executeCommand, openBrowser } = require("./cli/app.js");

const output = await executeCommand("agent-box", "ls -la /root", { returnData: true });
await openBrowser("agent-box", "https://example.com");
```

## Monorepo Architecture

| Workspace | Port | Description |
| --- | --- | --- |
| [`core/`](core/README.md) | — | Shared config, HTTP/auth transport (`apiKey`, `ssoToken`, Ed25519), canonical paths & process manager |
| [`api/`](api/README.md) | `3813` | TypeScript Express REST + WebSocket server, SQLite/Sequelize (17 models), Docker, Restic & schedulers |
| [`cli/`](cli/README.md) | — | Global `a2compute` CLI binary & Node.js programmatic SDK |
| [`ui/`](ui/README.md) | `3737` | Vue 3 + Vite dashboard, noVNC viewer, xterm.js terminal & built-in `/docs` portal |
| [`docker/`](docker/README.md) | — | Ubuntu desktop & terminal Dockerfiles (`noVNC-ubuntu/`) and WIP Alpine templates (`noVNC-alpine/`) |

## Development & Testing

Run all quality checks from the repository root:

```bash
npm run typecheck   # TypeScript type-check (api/)
npm run lint        # ESLint across core/, api/, cli/, and ui/
npm test            # Builds api/ and runs all 4 workspace test suites (56 tests)
npm run build       # Builds api/ (tsc) and ui/ (Vite production bundle)
```

Each workspace includes its own test suite and guide: [`core/test/`](core/test/README.md), [`cli/test/`](cli/test/README.md), [`ui/test/`](ui/test/README.md), and [`api/test/`](api/test/README.md).

## Contributing

Contributions are welcome! See **[CONTRIBUTING.md](CONTRIBUTING.md)** for local setup instructions, testing guidelines, and pull request conventions.

## License

This project is licensed under the **[MIT License](LICENSE)**.
