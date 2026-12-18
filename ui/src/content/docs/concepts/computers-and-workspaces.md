---
title: Computers & Workspaces
description: Organize Linux GUI desktops and headless terminal boxes into isolated workspaces.
---

Every sandbox in A2Compute is an isolated Docker container backed by persistent state and grouped inside a **Workspace**.

## Computer Types

Choose the runtime profile that matches your agent's workload:

| Type | Flag | Capabilities | Best For |
| --- | --- | --- | --- |
| **Linux Desktop** | `--type desktop` (default) | Full X11 GUI, Chromium/Firefox, noVNC viewer, SSH, bash, Python, GUI actions | Browser automation, visual QA, computer-use agents |
| **Terminal Box** | `--type terminal` | Headless Linux shell, SSH, tmux, bash, Node.js, Python, file transfers | Coding agents, build runners, data pipelines |

## Launching Computers

:::tabs
::tab{label="CLI"}
```bash
# Single desktop with custom viewport
a2compute create --name researcher-1 --type desktop --width 1280 --height 800

# Headless terminal box
a2compute create --name runner-1 --type terminal

# Fleet batch: spin up 3 identical sandboxes in one workspace
a2compute create --name worker --count 3 --wid <workspace-id>
```
::tab{label="REST API"}
```bash
# Streams SSE progress when port is omitted (returns JSON when an explicit port is provided).
# For batch provisioning (count 1-10), you can also call POST /api/start-containers-batch.
curl -X POST http://localhost:3813/api/start-container \
  -H "Authorization: Bearer a2c_pk_..." \
  -H "Content-Type: application/json" \
  -d '{
    "name": "researcher-1",
    "type": "desktop",
    "width": 1280,
    "height": 800
  }'
```
:::

## Lifecycle States

Computers transition through standard container states without losing their persistent filesystem:

- **`running`** — Live and accepting GUI, bash, SSH, and file requests.
- **`paused`** — Processes frozen in memory (`cgroups` freezer) for instant zero-CPU pause/resume.
- **`stopped`** — Gracefully halted; restart with `a2compute start --name <name>`.
- **Deleted** — Permanently removed. Pass `--all` to also delete attached volumes and snapshots.

```bash title="Lifecycle Commands"
a2compute pause   --name researcher-1
a2compute unpause --name researcher-1
a2compute stop    --name researcher-1
a2compute start   --name researcher-1
a2compute restart --name researcher-1
a2compute delete  --name researcher-1 --all
```

## Workspaces

Workspaces group related computers by project, client, or agent pipeline so you can filter fleets in the dashboard and manage containers cleanly.

```bash title="Workspace Management"
a2compute workspace-create --name "qa-fleet"
a2compute workspace-list
a2compute workspace-delete --wid <workspace-id>
```

:::note Isolated Per User Account
Workspaces, containers, API keys, and notifications are scoped to your A2Compute user account. Other users cannot see your fleet unless you explicitly grant access via an [Invite](/docs/collaboration-and-iam).
:::
