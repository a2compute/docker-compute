---
title: Snapshots & Cloning
description: Checkpoint container filesystems, roll back safely, and clone configured environments.
---

Snapshots let you capture the exact state of a computer before an agent performs destructive tests, installs packages, or runs untrusted scripts — and restore in seconds.

## Snapshot Modes

A2Compute supports two checkpoint depths:

- **Files & Configs (default)** — Fast, lightweight incremental checkpoint of `/root`, user files, and key configurations.
- **Full System (`--full-system`)** — Captures the entire OS root filesystem (`/`) including installed packages and system services.

```bash title="Create, List & Restore Snapshots"
# Fast workspace snapshot
a2compute snapshot-create --name dev-box --title "before-migration"

# Full root filesystem snapshot
a2compute snapshot-create --name dev-box --title "clean-ubuntu-with-chrome" --full-system

# View all snapshots for a computer
a2compute snapshot-list --name dev-box

# Restore to a previous snapshot
a2compute snapshot-restore --name dev-box --id <snapshot-id>
```

:::info Automatic Safety Snapshot Before Restore
Every time you run `snapshot-restore` (via CLI, UI, or API), A2Compute automatically creates a safety checkpoint of the container's current state first — so you never lose in-flight work by mistake.
:::

## Cloning Computers

Use **cloning** when you have configured one golden sandbox (with dependencies, browser profiles, or test repos) and want to fan out multiple parallel agent workers from it:

```bash title="Clone a Configured Sandbox"
a2compute clone --source golden-box --name worker-1
a2compute clone --source golden-box --name worker-2 --type desktop
```

Cloning preserves installed tools and files while assigning each clone its own independent Docker container, VNC port, and network identity.

## Automated Daily Snapshots

A2Compute automatically creates daily checkpoints (`daily-YYYY-MM-DD`) via the backend `snapshotScheduler` without requiring manual scheduling in the dashboard UI. The scheduler sweeps running containers every 15 minutes and captures a new automatic snapshot whenever at least 24 hours have elapsed since that container's last automatic snapshot.
