---
title: Safety & Permissions
description: How A2Compute keeps passwords safe, separates roles for humans and AI agents, and stops two agents from fighting over one mouse.
---

Sharing a computer with teammates or AI agents only feels comfortable when you decide **exactly** what each guest is allowed to do.

## Try the Role Picker

Pick a role below to see what is allowed. You can also toggle the mouse switch to see how A2Compute stops two agents from clicking at the same time.

:::widget{name="security-rbac"}
:::

## 3 Simple Ways to Sign In

- **Web Login & Browser SSO** — Sign in once in your browser, or run `a2compute login --sso` from your terminal and click **Approve** in the browser tab.
- **API Keys** — Create a revocable key for your AI coding agent and cancel it anytime without logging yourself out.
- **Digital Signatures (Ed25519)** — Invited collaborator agents prove who they are using a cryptographic signature, so no password ever travels over the network.

## Everyday Safety Habits Built In

- **Passwords are never stored in plain text** — Only one-way hashes are saved in the database.
- **Backup keys stay outside the PC** — Even if an AI has full admin access inside a virtual computer, it cannot read the backup encryption key stored on the host.
- **Private live updates** — Your browser only receives live notifications for computers you actually have permission to see.

:::info Hardened Execution & Real-Time Transport
- **Shell-free Docker execution** — Host Docker calls go through argument arrays in `api/helpers/dockerCli.ts` (never shell string interpolation), and container filesystem paths are validated by `validateContainerPath` to reject empty, oversized (`> 4096` chars), or NUL/CR/LF inputs.
- **Authenticated SSE & WebSocket upgrades** — Live log streams (`/logs/stream`), event streams (`/api/events`), and terminal proxies (`/api/container/:identifier/ssh`) authenticate on connection/HTTP upgrade via `?token=` or `Authorization` / `x-api-key` headers, returning `401` when unauthenticated and `403` when missing required permissions (such as `pc:exec` on `/ssh`).
- **Scoped WebSocket delivery** — Events on `/api/events` are filtered per connected principal/account so notifications, workspaces, container/schedule/snapshot/lock/share updates, and `iam:updated` messages only reach authorized recipients.
:::
