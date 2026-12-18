---
title: Snapshots, IAM & Collaboration
description: Manage checkpoints, audit history, invites, role grants, shared folders, and resource locks.
---

Complete CLI reference for checkpoints, audit logs, multi-agent IAM, shared folders, and coordination primitives.

## Snapshots

```bash title="Snapshots"
# Snapshot Files + Configs (fast)
a2compute snapshot-create --name agent-box --title "pre-deploy"

# Full root filesystem snapshot
a2compute snapshot-create --name agent-box --title "golden-os" --full-system

# List and restore (auto-snapshots current state before restoring)
a2compute snapshot-list    --name agent-box
a2compute snapshot-restore --name agent-box --id <snapshot-id>
```

## Activity History (`a2compute history`)

Inspect the audit log of bash, Python, Node, GUI, and scheduled actions recorded for a container.

| Flag | Type | Default | Description |
| --- | --- | --- | --- |
| `--name` | `str` | — | Container name or ID (**required**) |
| `--tail` | `int` | `20` | Fetch the last `N` entries (`optional`) |
| `--head` | `int` | — | Fetch the first `N` entries (`optional`) |

:::note Combining `--tail` and `--head`
Both `--tail` and `--head` may be combined in a single call. When both are omitted, `a2compute history` returns the last `20` entries.
:::

```bash title="Action History Examples"
# Last 20 entries (default)
a2compute history --name agent-box

# Last 25 entries
a2compute history --name agent-box --tail 25

# First 10 entries
a2compute history --name agent-box --head 10

# Combine first 5 and last 10 entries
a2compute history --name agent-box --head 5 --tail 10
```

## IAM & Invites

```bash title="Invites & Role Grants"
# Create a scoped invite token
a2compute invite-create \
  --name agent-box \
  --role operator \
  --kind agent \
  --uses 1 \
  --expires 24 \
  --create-os-user

# Accept an invite as a standalone agent or logged-in account (optionally supply --pkey <pem-or-path>)
a2compute invite-accept --token <token> --agent-name qa-bot --generate-key --save
a2compute invite-accept --token <token> --agent-name qa-bot --pkey ./id_ed25519.pub --save

# Revoke an outstanding invite by ID
a2compute invite-revoke --name agent-box --id <invite-id>

# Manage direct access grants
a2compute access-list   --name agent-box
a2compute access-grant  --name agent-box --agent-name alice --role contributor
a2compute access-revoke --name agent-box --principal <principal-id>
```

## Shared Folders

```bash title="Shared Volumes"
a2compute share-create --name shared-data
a2compute share-list
a2compute share-attach --share shared-data --name agent-box --mode rw
a2compute share-detach --share shared-data --name agent-box
a2compute share-delete --name shared-data
```

## Resource Locks

```bash title="Multi-Agent Coordination"
# Acquire and release timed resource locks
a2compute lock-acquire --name agent-box --resource gui --ttl 60
a2compute lock-release --name agent-box --resource gui
```
