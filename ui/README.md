# ui/

The A2Compute dashboard. A Vue 3 + Vite single-page app for managing containers visually.

## What it does

- **Fleet view** — grid of all containers as live VNC thumbnail cards
- **Computer view** — full-screen VNC session with keyboard/mouse control, clipboard sync, and audio streaming
- **Workspaces** — group and filter containers
- **Real-time updates & proxied streams** — Authenticated WebSocket connections through the API server (`/api/events`, `/api/container/:id/ssh`, `/api/container/:id/vnc`, `/api/container/:id/audio`) plus SSE (`/logs/stream`) keep desktops, terminals, audio, metrics, and logs working over both localhost and HTTPS tunnels without exposing raw container ports
- **Built-in documentation portal** — Interactive markdown docs and architecture schematics at `/docs`
- **Lifecycle controls** — start, stop, restart, pause, clone, snapshot, schedule, share, and delete from the UI or context menu
- **Toast notifications** — in-app stacking toasts for every action; OS-level push notifications when the tab is in the background

## Stack

- Vue 3 (`<script setup>`) + Pinia (state) + Vue Router
- Vite for dev server and builds
- noVNC (`@novnc/novnc`) for VNC rendering
- xterm.js for terminal display
- Hugeicons for icons

## Structure

```
ui/src/
├── App.vue               Root component — WS connection, global toast container
├── main.js               Pinia setup + localStorage persistence plugin
├── views/                Full-page views (FleetView, WorkspaceView, ComputerUsageView, docs/, …)
├── components/           Reusable UI pieces and modular modals (AgentCard, MiniVnc, NetworkCreateModal, ScheduleRunsModal, AccessEditGrantModal, …)
├── content/docs/         Markdown documentation portal content & manifest
├── stores/               Pinia stores (auth, containers, networks, notifications, sidebar, toast, workspaces)
├── helpers/              API helpers (with Bearer/token auth), WS client, utils, confirm & notify
├── assets/css/           Per-view and per-component stylesheets
└── router/               Vue Router config & RBAC navigation guards
```

## Running, Building & Testing

```bash
# via a2compute CLI (recommended)
a2compute app start

# dev server directly
npm run dev --workspace=ui

# production build
npm run build --workspace=ui

# unit tests (see test/README.md)
npm test --workspace=ui
```

Runs on port **3737**. The API defaults to port **3813**.

## Runtime URL Configuration

Before mounting, the dashboard fetches `/a2compute-config.json` (served dynamically with `Cache-Control: no-store` by Vite dev/preview from `A2COMPUTE_API_URL` / `A2COMPUTE_UI_URL` and `~/.a2compute/config.json`). Changing endpoints with `a2compute config --url <API_URL> --ui-url <UI_URL>` (or resetting with `--clear-url`, `--clear-ui-url`, or `--reset`) takes effect without rebuilding the UI. When `--ui-url` is configured, its hostname is also added automatically to Vite's `server.allowedHosts` on restart.
