# api/

The vncAPI backend. A TypeScript Express.js HTTP + WebSocket server that manages Docker containers running noVNC desktops and ttyd terminals.

## Responsibilities

- Create, start, stop, pause, restart, clone, and delete Docker containers via shell-free argument-array execution (`helpers/dockerCli.ts`)
- Enforce authentication, RBAC permissions (11 per-PC scopes), per-account workspace/fleet isolation, and Ed25519/API-key/session/SSO credentials (`middleware/auth.ts`, `helpers/iamService.ts`, `helpers/accountService.ts`)
- Persist containers, workspaces, accounts, IAM grants, snapshots, schedules, shared folders, locks, and notifications in SQLite (Sequelize ORM — 17 models)
- Serve an authenticated, principal-scoped WebSocket event stream (`/api/events`), `pc:exec`-gated terminal proxy (`/api/container/:id/ssh`), and `pc:view`-gated desktop noVNC (`/api/container/:id/vnc`) and audio (`/api/container/:id/audio`) WebSocket proxies
- Expose GUI automation endpoints (`/api/v1/computers/:id/*`), container stats/SSE log streaming, Restic snapshots, cron task scheduling, and file transfers
- Reconcile stale DB records against Docker on startup (`helpers/containerReconciler.ts`)

## Structure

```
api/
├── index.ts                Entry point — middleware, routes, WS server, DB connect & schedulers
├── config.ts               Port ranges, image names, RBAC permission maps, validation helpers
├── paths.ts                Resolved paths for data/, uploads/, and backups/
├── middleware/
│   └── auth.ts             Authentication, resource-creator, and per-PC RBAC middleware
├── routes/                 One file per resource group (auth, containers, computers, files, iam, networks, notifications, readiness, schedules, shares, snapshots, stats, workspaces, …)
├── helpers/
│   ├── dockerCli.ts        Shell-free Docker execFile/spawn wrappers + container path validator
│   ├── docker.ts           Container lifecycle wrappers (run, clone, resume, inspect)
│   ├── portUtils.ts        Automatic VNC/term/audio port allocation & readiness probes
│   ├── computerController.ts  GUI automation (xdotool, scrot)
│   ├── resticClient.ts     Restic CLI wrapper, tag parsing, and per-container snapshot locks
│   ├── snapshotManager.ts  Snapshot repo init, backup, list, restore, and retention
│   ├── snapshotScheduler.ts  Automatic daily container snapshot scheduler
│   ├── pcScheduler.ts      Cron/interval/once container task scheduler
│   ├── iamService.ts       Principal resolution, Ed25519 verification, RBAC grants & invites
│   ├── accountService.ts   User accounts, scrypt password hashing, AES-256-GCM API keys, SSO
│   ├── shareManager.ts     Host-backed shared folder mount helpers
│   ├── activityLogger.ts   Per-container JSONL command/action audit log
│   ├── imageUtils.ts       Avatar data-URL validation & safe filename helpers
│   └── containerReconciler.ts  Startup DB ↔ Docker reconciliation
├── db/
│   ├── index.ts            Sequelize connection + idempotent schema migrations
│   └── models/             17 Sequelize models + associations
├── ws/
│   ├── broadcast.ts        Principal- and permission-scoped real-time event fan-out
│   └── proxy.ts            Authenticated WebSocket upgrade handler (events, SSH, VNC & audio proxies)
└── test/                   Unit & integration security test suite (see test/README.md)
```

## Running & Testing

```bash
# via a2compute CLI (recommended)
a2compute app start

# build and run directly
npm run build --workspace=api
node api/dist/index.js

# development mode (TypeScript watch)
npm run dev --workspace=api

# typecheck and run tests
npm run typecheck --workspace=api
npm test --workspace=api
```

Default port: **3813** (override with `PORT` env var).

## Database

SQLite file at `api/data/vncapi.sqlite` (overridable via `A2COMPUTE_DATA_DIR`). Auto-created on first start. Schema is managed by Sequelize `sync()` + idempotent `addColumnIfMissing` migrations in `db/index.ts`.
