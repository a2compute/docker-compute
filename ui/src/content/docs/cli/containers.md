---
title: Containers & Workspaces
description: Create, list, start, stop, pause, clone, and delete containers and workspaces.
---

Manage the full lifecycle of Linux desktop and terminal containers and organize them into workspaces.

## `a2compute create`

Provision one or more isolated containers.

| Flag | Type | Default | Description |
| --- | --- | --- | --- |
| `--name` | `str` | auto | Name prefix for the container(s) |
| `--type` | `str` | `desktop` | Runtime type: `desktop` or `terminal` |
| `--password` | `str` | `alpine` | VNC password for desktop sessions |
| `--port` | `int` | auto (`6080+`) | Host VNC port to bind |
| `--count` | `int` | `1` (max `10`) | Number of containers to create in one batch |
| `--width` | `int` | `1024` | Screen width in pixels (`desktop` only) |
| `--height` | `int` | `768` | Screen height in pixels (`desktop` only) |
| `--wid` | `str` | — | Workspace ID to assign container(s) into |

```bash title="Create Examples"
a2compute create --name browser-agent --type desktop --width 1280 --height 800
a2compute create --name worker --type terminal --count 3 --wid ws_abc123
```

## Listing & Lifecycle Control

```bash title="Inspect & Control Containers"
a2compute list
a2compute start   --name browser-agent
a2compute stop    --name browser-agent
a2compute pause   --name browser-agent
a2compute unpause --name browser-agent
a2compute restart --name browser-agent
a2compute delete  --name browser-agent --all   # --all also removes attached volumes & snapshots
```

## `a2compute clone`

Clone an existing container into a new independent sandbox.

| Flag | Type | Required | Description |
| --- | --- | --- | --- |
| `--source` | `str` | Yes | Source container name or ID |
| `--name` | `str` | Yes | Name prefix for the cloned container |
| `--port` | `int` | No | Host VNC port (auto-assigned if omitted) |
| `--type` | `str` | No | `desktop` or `terminal` (defaults to `desktop` when omitted; does not inherit `terminal` from the source container) |

```bash
a2compute clone --source golden-dev --name feature-test-1
```

## Workspace Commands

```bash title="Workspaces"
a2compute workspace-create --name "production-agents"
a2compute workspace-list
a2compute workspace-delete --wid <workspace-id>
```
