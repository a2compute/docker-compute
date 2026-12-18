---
title: Networking & Shared Folders
description: Connect containers across private Docker networks and mount persistent shared volumes.
---

A2Compute lets you wire sandboxes together on isolated private networks and share persistent directories across multiple computers.

## Private Docker Networks

From the **Network** view (`/network`) in the dashboard or via the `/api/networks` endpoints, fleet owners can:

- Inspect every Docker bridge network and its attached containers with assigned private IPs.
- Create isolated private networks so a web-app sandbox, a database container, and a browser-testing agent communicate over internal DNS without exposing ports publicly.
- Connect or disconnect live containers from networks without restarting them.

:::note Account-Scoped Resource Management
Creating, attaching, and deleting Docker networks and shared folders is enforced by `requireResourceCreator` (`canManageAccountResources`). Registered user accounts and the system owner can manage their own networks and shared folders, while invite-only collaborator principals scoped to a single PC are blocked from modifying them.
:::

## Shared Folders

Shared folders are persistent named volumes that can be mounted simultaneously into one or more computers — ideal for sharing datasets, build caches, or agent handoff artifacts.

```bash title="Shared Folder Workflow"
# Create a shared folder
a2compute share-create --name team-artifacts

# Attach read-write to the builder PC and read-only to the QA PC
a2compute share-attach --share team-artifacts --name builder-box --mode rw
a2compute share-attach --share team-artifacts --name qa-box      --mode ro

# List all shares and current mounts
a2compute share-list

# Detach or delete when finished
a2compute share-detach --share team-artifacts --name qa-box
a2compute share-delete --name team-artifacts
```

:::tip Read-Only Safety for Reviewer Agents
Mount shared folders with `--mode ro` on untrusted or evaluator sandboxes so they can inspect build outputs without modifying source files.
:::
