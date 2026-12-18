---
title: Snapshots, IAM & Notifications
description: Create/preview/restore snapshots, manage invites and grants, mount shared folders, coordinate resource locks, and handle notifications with live-captured responses.
---

Reference for encrypted container snapshots, per-PC IAM grants & invite links, shared Docker volumes, advisory resource locks, and direct user invitations / notifications.

## Snapshots

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/container/:identifier/snapshots` | `pc:snapshots:read` | List snapshots in chronological order for a container |
| `POST` | `/api/container/:identifier/snapshots` | `pc:snapshots:write` | Create a manual snapshot (`{ "title?", "fullSystem?" }`) |
| `GET` | `/api/container/:identifier/snapshots/:snapshotId/preview` | `pc:snapshots:read` | Inspect snapshot stats, diff vs previous snapshot, and `/root` files |
| `POST` | `/api/container/:identifier/snapshots/:snapshotId/restore` | `pc:snapshots:restore` | Auto-save current state, stage pre-boot restore, and restart PC |
| `DELETE` | `/api/container/:identifier/snapshots/:snapshotId` | `pc:snapshots:delete` | Prune and delete a single snapshot |

:::tabs
::tab{label="200 OK (POST create)"}
```json title="200 OK — POST /api/container/:identifier/snapshots"
{
  "success": true,
  "message": "Snapshot 926858a2 (probe-snap, files-configs) created for \"pmprobe1\".",
  "snapshot": {
    "id": "926858a2",
    "fullId": "926858a246328c931656d4f8d185d21a1070d71e3121228a36ffd70f3ed051ea",
    "title": "probe-snap",
    "kind": "manual",
    "scope": "files-configs",
    "changes": 0,
    "createdAt": "2026-12-18T00:19:41.085Z"
  }
}
```
::tab{label="200 OK (GET preview)"}
```json title="200 OK — GET /snapshots/:snapshotId/preview (first 5 rootFiles shown)"
{
  "success": true,
  "containerName": "pmprobe1",
  "snapshot": {
    "id": "926858a2",
    "fullId": "926858a246328c931656d4f8d185d21a1070d71e3121228a36ffd70f3ed051ea",
    "title": "probe-snap",
    "kind": "manual",
    "scope": "files-configs",
    "changes": 0,
    "createdAt": "2026-12-18T00:19:41.085Z",
    "paths": [
      "/etc",
      "/home",
      "/opt",
      "/root",
      "/usr/local"
    ]
  },
  "stats": {
    "totalSize": 485636791,
    "totalFileCount": 2229
  },
  "diff": {
    "previousId": "ec0003d2",
    "added": 0,
    "removed": 0,
    "changed": 0,
    "entries": [],
    "truncated": false
  },
  "rootFiles": [
    {
      "name": ".ICEauthority",
      "path": "/root/.ICEauthority",
      "type": "file",
      "size": 318,
      "mode": "600"
    },
    {
      "name": ".Xauthority",
      "path": "/root/.Xauthority",
      "type": "file",
      "size": 104,
      "mode": "600"
    },
    {
      "name": ".bashrc",
      "path": "/root/.bashrc",
      "type": "file",
      "size": 3106,
      "mode": "644"
    },
    {
      "name": ".cache",
      "path": "/root/.cache",
      "type": "dir",
      "size": 0,
      "mode": "700"
    },
    {
      "name": ".config",
      "path": "/root/.config",
      "type": "dir",
      "size": 0,
      "mode": "755"
    }
  ]
}
```
::tab{label="200 OK (POST restore)"}
```json title="200 OK — POST /snapshots/:snapshotId/restore"
{
  "success": true,
  "message": "Container \"pmprobe1\" restored to snapshot 926858a2 (pre-restore state saved as 73831757).",
  "containerName": "pmprobe1",
  "restoredSnapshotId": "926858a2",
  "preRestoreSnapshot": {
    "id": "73831757",
    "fullId": "7383175735d05de595692023495f8ad6ecce52c9fab003fdf2643d2da9d29f1f",
    "title": "pre-restore-926858a2",
    "kind": "pre-restore",
    "scope": "files-configs",
    "changes": 0,
    "createdAt": "2026-12-18T00:19:54.329Z"
  }
}
```
::tab{label="200 OK (DELETE)"}
```json title="200 OK — DELETE /snapshots/:snapshotId"
{
  "success": true,
  "message": "Snapshot 926858a2 deleted for \"pmprobe1\".",
  "containerName": "pmprobe1",
  "deletedSnapshotId": "926858a2"
}
```
::tab{label="400 / 404 Errors"}
```json title="400 Bad Request — Invalid fullSystem flag"
{
  "success": false,
  "error": "fullSystem must be a boolean."
}
```
```json title="400 Bad Request — Invalid snapshot ID"
{
  "success": false,
  "error": "Invalid snapshot ID. Must be a 6-64 character hexadecimal ID."
}
```
```json title="404 Not Found — Snapshot missing"
{
  "success": false,
  "error": "Snapshot \"deadbeef\" not found for container \"pmprobe1\"."
}
```
:::

## IAM, Grants & Shareable Invite Links

Available per-PC permission scopes (11 total): `pc:view`, `pc:gui`, `pc:exec`, `pc:files:read`, `pc:files:write`, `pc:snapshots:read`, `pc:snapshots:write`, `pc:snapshots:restore`, `pc:snapshots:delete`, `pc:lifecycle`, `pc:iam:admin`.

| Method | Endpoint | Auth / Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/container/:identifier/access` | `pc:iam:admin` | List principals, grants, available permissions, and built-in role map |
| `POST` | `/api/container/:identifier/access` | `pc:iam:admin` | Grant access (`viewer`, `contributor`, `operator`, `owner`, or `custom`) |
| `PATCH` | `/api/container/:identifier/access/:principalId` | `pc:iam:admin` | Update role, custom `permissions`, or `osUser` |
| `DELETE` | `/api/container/:identifier/access/:principalId` | `pc:iam:admin` | Revoke access and scoped session tokens |
| `GET` | `/api/container/:identifier/invites` | `pc:iam:admin` | List active invite links for a PC |
| `POST` | `/api/container/:identifier/invites` | `pc:iam:admin` | Create a time-limited, usage-capped `a2c_inv_*` invite link |
| `DELETE` | `/api/container/:identifier/invites/:inviteId` | `pc:iam:admin` | Revoke an invite link |
| `GET` | `/api/invites/:token` | Public | Inspect non-sensitive invite details before accepting |
| `POST` | `/api/invites/:token/accept` | Public / Account | Accept an invite (returns scoped `sessionKey` or links to signed-in account) |

:::tabs
::tab{label="200 OK (POST access)"}
```json title="200 OK — POST /api/container/:identifier/access"
{
  "success": true,
  "message": "Access granted to \"pm_viewer_tmp\" on \"pmprobe1\".",
  "principal": {
    "id": "e385c6b3-4d4e-4dbd-a985-f27c013a7d7e",
    "name": "pm_viewer_tmp",
    "kind": "agent"
  },
  "role": "viewer",
  "permissions": [
    "pc:view",
    "pc:files:read",
    "pc:snapshots:read"
  ],
  "osUser": null,
  "sessionKey": "a2c_sess_1fdee98e35329c8d91cdd5adcfa7516386c3bb23c76ff48f"
}
```
::tab{label="200 OK (PATCH access)"}
```json title="200 OK — PATCH /api/container/:identifier/access/:principalId"
{
  "success": true,
  "message": "Permissions updated.",
  "role": "contributor",
  "permissions": [
    "pc:view",
    "pc:gui",
    "pc:exec",
    "pc:files:read",
    "pc:files:write",
    "pc:snapshots:read",
    "pc:snapshots:write"
  ],
  "osUser": null
}
```
::tab{label="200 OK (POST invite create)"}
```json title="200 OK — POST /api/container/:identifier/invites"
{
  "success": true,
  "message": "Invite created for \"pmprobe1\" (contributor).",
  "invite": {
    "id": "0bd62bf3-00a9-4e53-b720-0205046459b4",
    "token": "a2c_inv_18e6b80c024d66dad10675a5263c8b3867e8b8b6",
    "inviteUrl": "http://localhost:3737/invite/a2c_inv_18e6b80c024d66dad10675a5263c8b3867e8b8b6",
    "containerName": "pmprobe1",
    "principalKind": "agent",
    "role": "contributor",
    "permissions": [
      "pc:view",
      "pc:gui",
      "pc:exec",
      "pc:files:read",
      "pc:files:write",
      "pc:snapshots:read",
      "pc:snapshots:write"
    ],
    "maxUses": 1,
    "expiresAt": "2026-12-18T01:21:44.827Z"
  }
}
```
::tab{label="200 OK (POST invite accept)"}
```json title="200 OK — POST /api/invites/:token/accept (standalone agent)"
{
  "success": true,
  "linkedToAccount": false,
  "message": "Access granted to \"pmprobe1\" for pm_ed_agent_tmp (contributor).",
  "principal": {
    "id": "c8c82b90-652d-469a-84fb-612d6fb418db",
    "name": "pm_ed_agent_tmp",
    "kind": "agent",
    "publicKey": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA0SEgqjQyDndHW9bjUXmFKpnxJ9mipcURsyA6btK9cNA=\n-----END PUBLIC KEY-----"
  },
  "grant": {
    "containerName": "pmprobe1",
    "containerId": "c971c843-dd45-40af-a85c-03949ed3ef17",
    "role": "contributor",
    "permissions": [
      "pc:view",
      "pc:gui",
      "pc:exec",
      "pc:files:read",
      "pc:files:write",
      "pc:snapshots:read",
      "pc:snapshots:write"
    ],
    "osUser": null
  },
  "sessionKey": "a2c_sess_aac75e5a286676e7f0fa1cf1e6aad7bd19eeea651321c03e",
  "expiresAt": "2026-12-25T00:21:44.902Z"
}
```
::tab{label="400 / 403 / 404 / 410 Errors"}
```json title="400 Bad Request — Invalid principal name"
{
  "success": false,
  "error": "Valid principal name (1-48 chars) is required."
}
```
```json title="403 Forbidden — Missing pc:iam:admin"
{
  "success": false,
  "error": "Forbidden: \"pm_viewer_tmp\" lacks permission \"pc:iam:admin\" on \"pmprobe1\"."
}
```
```json title="404 Not Found — Invite revoked or missing"
{
  "success": false,
  "error": "Invite not found or revoked."
}
```
```json title="410 Gone — Max uses reached"
{
  "success": false,
  "error": "Invite has already reached its maximum uses."
}
```
:::

## Shared Folders & Resource Locks

| Method | Endpoint | Auth / Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/shares` | Authenticated | List owned or visible mounted shared folders |
| `POST` | `/api/shares` | Owner / Account | Create a persistent Docker volume (`{ "name": "pmprobeshare", "workspaceId?" }`) |
| `POST` | `/api/shares/:shareId/attach` | Owner / Account | Attach share to an owned container (`{ "containerName", "mode": "rw"|"ro", "mountPath?" }`) |
| `POST` | `/api/shares/:shareId/detach` | Owner / Account | Detach share from an owned container (`{ "containerName" }`) |
| `DELETE` | `/api/shares/:shareId` | Owner / Account | Detach from all containers and delete the backing Docker volume |
| `GET` | `/api/container/:identifier/locks` | `pc:view` | List active advisory resource locks on a PC |
| `POST` | `/api/container/:identifier/locks/acquire` | `pc:gui` / `pc:files:write` | Acquire or renew a TTL lock (`{ "resource": "gui", "ttlSeconds": 60 }`) |
| `POST` | `/api/container/:identifier/locks/release` | Holder / `pc:iam:admin` | Release an active resource lock (`{ "resource": "gui" }`) |

:::tabs
::tab{label="200 OK (create & attach share)"}
```json title="200 OK — POST /api/shares"
{
  "success": true,
  "message": "Shared folder \"pmprobeshare\" created (volume: a2compute_share_pmprobeshare).",
  "share": {
    "id": "052f0559-bec6-4bc4-abd5-2170b87eb1cc",
    "name": "pmprobeshare",
    "volumeName": "a2compute_share_pmprobeshare",
    "workspaceId": "2609375e-6396-4a10-82e8-01bd86020667",
    "createdBy": "bishopemmy",
    "ownerPrincipalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "uid": 1,
    "updatedAt": "2026-12-18T00:20:23.145Z",
    "createdAt": "2026-12-18T00:20:23.145Z"
  }
}
```
```json title="200 OK — POST /api/shares/:shareId/attach"
{
  "success": true,
  "message": "Attached share \"pmprobeshare\" to \"pmprobe1\" at /mnt/shared/pmprobeshare (rw).",
  "shareName": "pmprobeshare",
  "containerName": "pmprobe1",
  "mountPath": "/mnt/shared/pmprobeshare",
  "mode": "rw"
}
```
::tab{label="200 OK (acquire & release lock)"}
```json title="200 OK — POST /api/container/:identifier/locks/acquire"
{
  "success": true,
  "message": "Acquired \"gui\" lock on \"pmprobe1\" for 60s.",
  "lock": {
    "containerName": "pmprobe1",
    "resource": "gui",
    "holderPrincipalId": "c8c82b90-652d-469a-84fb-612d6fb418db",
    "holderName": "pm_ed_agent_tmp",
    "expiresAt": "2026-12-18T00:22:45.014Z"
  }
}
```
```json title="200 OK — POST /api/container/:identifier/locks/release"
{
  "success": true,
  "message": "Released \"gui\" lock on \"pmprobe1\"."
}
```
::tab{label="409 Conflict (lock held / duplicate share)"}
```json title="409 Conflict — Lock held by another principal"
{
  "success": false,
  "error": "Resource \"gui\" is locked by pm_ed_agent_tmp until 2026-12-18T00:22:45.014Z.",
  "lock": {
    "resource": "gui",
    "holderPrincipalId": "c8c82b90-652d-469a-84fb-612d6fb418db",
    "holderName": "pm_ed_agent_tmp",
    "expiresAt": "2026-12-18T00:22:45.014Z"
  }
}
```
```json title="409 Conflict — Duplicate share name"
{
  "success": false,
  "error": "Shared folder \"pmprobeshare\" already exists."
}
```
::tab{label="403 Forbidden"}
```json title="403 Forbidden — Not lock holder or admin"
{
  "success": false,
  "error": "Only pm_ed_agent_tmp or a PC admin can release this lock."
}
```
:::

## Direct User Invites & Notifications Inbox

| Method | Endpoint | Auth / Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/container/:identifier/user-invites` | `pc:iam:admin` | List direct registered-user invites sent for this PC |
| `POST` | `/api/container/:identifier/user-invites` | `pc:iam:admin` | Invite a registered user by username/email (`{ "identifier", "role?", "permissions?" }`) |
| `DELETE` | `/api/container/:identifier/user-invites/:inviteId` | `pc:iam:admin` | Cancel a pending direct user invite |
| `GET` | `/api/notifications` | Authenticated | Fetch up to 100 inbox notifications enriched with sender metadata + `unreadCount` |
| `POST` | `/api/notifications/read-all` | Authenticated | Mark all unread notifications as read |
| `POST` | `/api/notifications/:id/read` | Authenticated | Mark a single notification as read |
| `POST` | `/api/notifications/:id/accept` | Authenticated | Accept a pending `pc_invite` notification and create the `PcAccessGrant` |
| `POST` | `/api/notifications/:id/reject` | Authenticated | Reject a pending `pc_invite` notification |

:::tabs
::tab{label="200 OK (GET notifications & read-all)"}
```json title="200 OK — GET /api/notifications"
{
  "success": true,
  "notifications": [],
  "unreadCount": 0
}
```
```json title="200 OK — POST /api/notifications/read-all"
{
  "success": true
}
```
::tab{label="200 OK (accept invite)"}
```json title="200 OK — POST /api/notifications/:id/accept"
{
  "success": true,
  "message": "Accepted invitation to \"pmprobe1\".",
  "notification": {
    "id": "bb0e8400-e29b-41d4-a716-446655440060",
    "recipientUid": 2,
    "recipientPrincipalId": "550e8400-e29b-41d4-a716-446655440002",
    "senderUid": 1,
    "senderPrincipalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "senderName": "Bishop Emmyred",
    "senderUsername": "bishopemmy",
    "senderDisplayName": "Bishop Emmyred",
    "senderEmail": "bishopemmyred@gmail.com",
    "senderAvatarUrl": null,
    "isSystem": false,
    "type": "pc_invite",
    "title": "Access invite to \"pmprobe1\"",
    "message": "Bishop Emmyred invited you to \"pmprobe1\" with contributor privileges.",
    "containerName": "pmprobe1",
    "containerId": "c971c843-dd45-40af-a85c-03949ed3ef17",
    "role": "contributor",
    "permissions": [
      "pc:view",
      "pc:gui",
      "pc:exec",
      "pc:files:read",
      "pc:files:write",
      "pc:snapshots:read",
      "pc:snapshots:write"
    ],
    "osUser": null,
    "createOsUser": false,
    "status": "accepted",
    "readAt": "2026-12-18T00:22:05.000Z",
    "respondedAt": "2026-12-18T00:22:05.000Z",
    "createdAt": "2026-12-18T00:21:45.000Z",
    "updatedAt": "2026-12-18T00:21:45.000Z"
  },
  "grant": {
    "containerName": "pmprobe1",
    "containerId": "c971c843-dd45-40af-a85c-03949ed3ef17",
    "role": "contributor",
    "permissions": [
      "pc:view",
      "pc:gui",
      "pc:exec",
      "pc:files:read",
      "pc:files:write",
      "pc:snapshots:read",
      "pc:snapshots:write"
    ],
    "osUser": null
  }
}
```
::tab{label="400 / 404 Errors"}
```json title="400 Bad Request — Missing username/email"
{
  "success": false,
  "error": "Username or email is required."
}
```
```json title="400 Bad Request — Target already owns PC"
{
  "success": false,
  "error": "\"bishopemmy\" is already the owner of \"pmprobe1\"."
}
```
```json title="404 Not Found — Registered user not found"
{
  "success": false,
  "error": "No registered user found matching \"no_such_user_999\"."
}
```
```json title="404 Not Found — Invitation not found"
{
  "success": false,
  "error": "Invitation not found."
}
```
:::
