---
title: Collaboration & IAM
description: Share PCs with teammates or subagents using role-based invites, resource locks, and notifications.
---

A2Compute includes built-in **Identity & Access Management (IAM)**, resource locks, and real-time inbox notifications.

## Role-Based Access Control (RBAC)

When inviting a human collaborator or subagent to a computer, assign one of four built-in roles (or custom permissions):

| Role | View Screen (`pc:view`) | GUI Control (`pc:gui`) | Shell Exec (`pc:exec`) | Files Read/Write | Snapshots | Lifecycle (`pc:lifecycle`) | IAM Admin |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **owner** | Yes | Yes | Yes | Read & Write | Full (`read`, `write`, `restore`, `delete`) | Yes | Yes |
| **operator** | Yes | Yes | Yes | Read & Write | Full (`read`, `write`, `restore`, `delete`) | Yes | No |
| **contributor** | Yes | Yes | Yes | Read & Write | Read & Create (`read`, `write`) | No | No |
| **viewer** | Yes | No | No | Read only | Read | No | No |

## Inviting Teammates or Subagents

:::steps
::step{title="Create a scoped invite link or token"}
```bash
a2compute invite-create \
  --name agent-box \
  --role contributor \
  --kind agent \
  --uses 1 \
  --expires 24
```
Pass `--create-os-user` to automatically provision an isolated Linux user account inside the container for the invited principal.

::step{title="Accept the invite"}
Teammates can open the invite URL (`/invite/<token>`) in their browser, or an agent can accept it directly from the CLI:

```bash
a2compute invite-accept --token <invite-token> --agent-name reviewer-agent --generate-key --save
```

::step{title="Audit or revoke access anytime"}
```bash
a2compute access-list   --name agent-box
a2compute access-revoke --name agent-box --principal <principal-id>
```
:::

## Resource Locks

Multiple agents operating on the same computer can prevent cursor/shell collisions with timed advisory locks:

```bash title="Advisory Resource Locking"
# Acquire and release a timed GUI lock
a2compute lock-acquire --name agent-box --resource gui --ttl 60
a2compute lock-release --name agent-box --resource gui
```

## Notifications Inbox

Events such as collaboration invites, role grants, and system alerts appear in the top-bar **Notification Bell** (showing the latest 5 alerts) and in the full two-pane **Notifications** inbox (`/notifications`).
