---
title: Memory & PC Lifecycle
description: What Running, Paused, and Stopped mean for your files and RAM, and how A2Compute keeps storage neat.
---

Just like a real laptop, a virtual PC can be awake, paused in place, or powered off. Click any state below to see what happens to your open apps, your files, and your host computer's memory.

## Virtual PC States

:::widget{name="lifecycle-machine"}
:::

## How Storage Stays Clean

A2Compute keeps three kinds of data neatly separated so nothing gets tangled:

1. **Your main notebook (`vncapi.sqlite`)** — Remembers your workspaces, users, permissions, and schedules.
2. **One history file per PC (`history/<name>.db`)** — Every computer gets its own small activity log. When you delete a PC, its log disappears cleanly in one step.
3. **Private backups vs. Shared folders** — Each PC has its own private backup safe, while **Shared Folders** (`/mnt/shared`) live separately so deleting or restoring one PC never wipes files shared across your team.

:::note Automatic Sync on Startup
If you ever stop or remove a container directly in Docker Desktop, A2Compute checks Docker on startup and automatically tidies up its records so the dashboard always matches reality.
:::
