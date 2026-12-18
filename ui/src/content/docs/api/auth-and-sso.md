---
title: Auth, Profile & SSO
description: Register, sign in, verify Ed25519 challenges, manage API keys, upload profile avatars, and orchestrate CLI browser SSO with live-captured responses.
---

Account lifecycle, Ed25519 challenge-response auth, personal API keys (`a2c_pk_*`), avatar uploads, and the browser Single Sign-On handshake for the CLI.

## Account & Session Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/auth/status` | Public | Check whether accounts exist and whether auth is required |
| `POST` | `/api/auth/register` | Public | Create a new user account (`username`, `email`, `password`, `displayName?`) |
| `POST` | `/api/auth/login` | Public | Sign in with `identifier` (username or email) + `password` |
| `POST` | `/api/auth/logout` | Optional Bearer | Revoke the caller's active `a2c_sess_*` session token |
| `GET` | `/api/auth/whoami` | Authenticated | Return current principal, user profile, optional `?pc=` grant, 11 scopes, and role map |
| `POST` | `/api/auth/challenge` | Public | Request a 2-minute Ed25519 nonce challenge (`{ "principal": "..." }`) |
| `POST` | `/api/auth/verify` | Public | Verify base64 Ed25519 signature (`{ "challengeId", "signature" }`) for a 24h session |
| `GET` | `/api/auth/profile` | Account | Return the signed-in user's profile |
| `PATCH` | `/api/auth/profile` | Account | Update `displayName`, `email`, `bio`, or `avatarUrl` |
| `POST` | `/api/auth/change-password` | Account | Change password (`{ "currentPassword", "newPassword" }`) and revoke other sessions |

:::tabs
::tab{label="200 OK (status)"}
```json title="200 OK — GET /api/auth/status"
{
  "success": true,
  "accountsExist": true,
  "authRequired": true,
  "registrationOpen": true
}
```
::tab{label="200 OK (whoami)"}
```json title="200 OK — GET /api/auth/whoami?pc=pmprobe1"
{
  "success": true,
  "principal": {
    "id": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "name": "bishopemmy",
    "kind": "user",
    "isSystemOwner": false,
    "hasAccount": true,
    "uid": 1,
    "displayName": "Bishop Emmyred",
    "email": "bishopemmyred@gmail.com",
    "scopedContainerName": null,
    "authMethod": "apikey"
  },
  "user": {
    "id": 1,
    "principalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "username": "bishopemmy",
    "email": "bishopemmyred@gmail.com",
    "displayName": "Bishop Emmyred",
    "bio": null,
    "avatarUrl": null,
    "lastLoginAt": "2026-12-17T17:59:30.568Z",
    "createdAt": "2026-12-16T14:55:55.299Z"
  },
  "grant": {
    "allowed": true,
    "viaGrant": false,
    "permissions": [
      "pc:view",
      "pc:gui",
      "pc:exec",
      "pc:files:read",
      "pc:files:write",
      "pc:snapshots:read",
      "pc:snapshots:write",
      "pc:snapshots:restore",
      "pc:snapshots:delete",
      "pc:lifecycle",
      "pc:iam:admin"
    ],
    "role": "owner",
    "osUser": null
  },
  "availablePermissions": [
    "pc:view",
    "pc:gui",
    "pc:exec",
    "pc:files:read",
    "pc:files:write",
    "pc:snapshots:read",
    "pc:snapshots:write",
    "pc:snapshots:restore",
    "pc:snapshots:delete",
    "pc:lifecycle",
    "pc:iam:admin"
  ],
  "roles": {
    "owner": [
      "pc:view",
      "pc:gui",
      "pc:exec",
      "pc:files:read",
      "pc:files:write",
      "pc:snapshots:read",
      "pc:snapshots:write",
      "pc:snapshots:restore",
      "pc:snapshots:delete",
      "pc:lifecycle",
      "pc:iam:admin"
    ],
    "operator": [
      "pc:view",
      "pc:gui",
      "pc:exec",
      "pc:files:read",
      "pc:files:write",
      "pc:snapshots:read",
      "pc:snapshots:write",
      "pc:snapshots:restore",
      "pc:snapshots:delete",
      "pc:lifecycle"
    ],
    "contributor": [
      "pc:view",
      "pc:gui",
      "pc:exec",
      "pc:files:read",
      "pc:files:write",
      "pc:snapshots:read",
      "pc:snapshots:write"
    ],
    "viewer": [
      "pc:view",
      "pc:files:read",
      "pc:snapshots:read"
    ]
  }
}
```
::tab{label="200 OK (challenge & verify)"}
```json title="200 OK — POST /api/auth/challenge"
{
  "success": true,
  "challengeId": "17e4ee78-9836-40b1-899c-1e2270e321fb",
  "nonce": "08a12888823ce6e51a0aa85275e58dc6cb81e5dcf23de19c",
  "expiresAt": "2026-12-18T00:23:44.962Z"
}
```
```json title="200 OK — POST /api/auth/verify"
{
  "success": true,
  "sessionKey": "a2c_sess_b3f2be0607387273c9ec48fafb199d7a9fcd653d2708c67a",
  "expiresAt": "2026-12-19T00:21:44.973Z",
  "principal": {
    "id": "c8c82b90-652d-469a-84fb-612d6fb418db",
    "name": "pm_ed_agent_tmp",
    "kind": "agent"
  }
}
```
::tab{label="201 / 200 (register & login)"}
```json title="201 Created — POST /api/auth/register"
{
  "success": true,
  "user": {
    "id": 1,
    "principalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "username": "bishopemmy",
    "email": "bishopemmyred@gmail.com",
    "displayName": "Bishop Emmyred",
    "bio": null,
    "avatarUrl": null,
    "lastLoginAt": "2026-12-17T17:59:30.568Z",
    "createdAt": "2026-12-16T14:55:55.299Z"
  },
  "sessionKey": "a2c_sess_713e2e346530f301f5edf0b5c25f0343e9bf1467def41a38",
  "workspace": {
    "id": "2609375e-6396-4a10-82e8-01bd86020667",
    "name": "Bishop Emmyred's Workspace"
  }
}
```
```json title="200 OK — POST /api/auth/login"
{
  "success": true,
  "user": {
    "id": 1,
    "principalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "username": "bishopemmy",
    "email": "bishopemmyred@gmail.com",
    "displayName": "Bishop Emmyred",
    "bio": null,
    "avatarUrl": null,
    "lastLoginAt": "2026-12-17T17:59:30.568Z",
    "createdAt": "2026-12-16T14:55:55.299Z"
  },
  "sessionKey": "a2c_sess_713e2e346530f301f5edf0b5c25f0343e9bf1467def41a38"
}
```
::tab{label="400 / 401 / 404 / 409 Errors"}
```json title="400 Bad Request — Short password (register)"
{
  "success": false,
  "error": "Password must be at least 8 characters long."
}
```
```json title="401 Unauthorized — Wrong credentials (login)"
{
  "success": false,
  "error": "Invalid username/email or password."
}
```
```json title="401 Unauthorized — Expired/invalid challenge (verify)"
{
  "success": false,
  "error": "Challenge expired or invalid."
}
```
```json title="409 Conflict — Duplicate account (register)"
{
  "success": false,
  "error": "An account with that username or email already exists."
}
```
:::

## Profile & Avatar Upload

:::endpoint{method="POST" path="/api/user/update-avatar" auth="Account"}
Accepts `{ "img": "data:image/png;base64,..." }` (or `{ "img": null }` to remove), saves the image under `api/uploads/avatar/<username>-<timestamp>-<id>.<ext>`, deletes the previous avatar file, and serves it under `/uploads/avatar/...`.
:::

:::tabs
::tab{label="200 OK (avatar)"}
```json title="200 OK — POST /api/user/update-avatar"
{
  "success": true,
  "user": {
    "id": 1,
    "principalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "username": "bishopemmy",
    "email": "bishopemmyred@gmail.com",
    "displayName": "Bishop Emmyred",
    "bio": null,
    "avatarUrl": "bishopemmy-20261218001727-8796.png",
    "lastLoginAt": "2026-12-17T17:59:30.568Z",
    "createdAt": "2026-12-16T14:55:55.299Z"
  },
  "avatarUrl": "bishopemmy-20261218001727-8796.png",
  "avatarPath": "/uploads/avatar/bishopemmy-20261218001727-8796.png"
}
```
::tab{label="400 Bad Request"}
```json title="400 Bad Request — Invalid Avatar Data URL"
{
  "success": false,
  "error": "Invalid avatar image. Expected a base64 data URL or null to remove."
}
```
```json title="400 Bad Request — Invalid Display Name (PATCH /profile)"
{
  "success": false,
  "error": "Display name must be 1-80 characters."
}
```
::tab{label="403 Forbidden"}
```json title="403 Forbidden — Non-Account Principal"
{
  "success": false,
  "error": "Forbidden: Sign in with a registered user account to access this resource."
}
```
:::

## Personal API Keys

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/auth/api-keys` | Account | List your account's API keys (15-char `keyPrefix` + metadata) |
| `POST` | `/api/auth/api-keys` | Account | Create a new API key (`{ "name": "CI Key", "expiresInDays?": 90, "scopes?": ["*"] }`) |
| `GET` | `/api/auth/api-keys/:id/secret` | Account | Decrypt and retrieve the raw `a2c_pk_*` secret for an active key |
| `DELETE` | `/api/auth/api-keys/:id` | Account | Permanently delete / revoke an API key |

:::tabs
::tab{label="201 Created (POST)"}
```json title="201 Created — POST /api/auth/api-keys"
{
  "success": true,
  "apiKey": {
    "id": "b6f7e951-bca3-40a0-a52a-7f66a8b6d6f7",
    "name": "postman-probe-key",
    "keyPrefix": "a2c_pk_f1eb85dd",
    "scopes": [
      "*"
    ],
    "lastUsedAt": null,
    "expiresAt": "2027-01-17T00:17:27.464Z",
    "revokedAt": null,
    "active": true,
    "canCopy": true,
    "createdAt": "2026-12-18T00:17:27.465Z"
  },
  "rawKey": "a2c_pk_f1eb85ddc1c9573a63726285b4546e60c21100f5ce2fc396"
}
```
::tab{label="200 OK (GET secret)"}
```json title="200 OK — GET /api/auth/api-keys/:id/secret"
{
  "success": true,
  "rawKey": "a2c_pk_f1eb85ddc1c9573a63726285b4546e60c21100f5ce2fc396"
}
```
::tab{label="200 OK (DELETE)"}
```json title="200 OK — DELETE /api/auth/api-keys/:id"
{
  "success": true,
  "message": "API key revoked."
}
```
::tab{label="400 / 404 Errors"}
```json title="400 Bad Request — Invalid expiry"
{
  "success": false,
  "error": "expiresInDays must be between 1 and 3650."
}
```
```json title="404 Not Found"
{
  "success": false,
  "error": "API key not found."
}
```
:::

## CLI Browser Single Sign-On (SSO)

:::endpoint{method="POST" path="/api/auth/sso/start" auth="Public"}
Initiates a 10-minute CLI SSO request (`{ "name?", "deviceType?", "uiUrl?" }`). Returns `requestId`, `pollSecret`, `userCode`, `verifyUrl`, and `expiresAt`.
:::

:::endpoint{method="GET" path="/api/auth/sso/poll/:requestId" auth="Poll Secret (x-sso-poll-secret or ?secret=)"}
Polled by the CLI while waiting for browser approval. Returns `pending`, `approved` (delivering the 1-year token once), `consumed`, `denied`, or `expired`.
:::

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/auth/sso/request/:requestId` | Account | Inspect pending SSO request details on `/sso/approve` |
| `POST` | `/api/auth/sso/request/:requestId/approve` | Account | Approve request (`{ "name?" }`) and issue 1-year CLI session token |
| `POST` | `/api/auth/sso/request/:requestId/deny` | Account | Deny pending SSO request |
| `GET` | `/api/auth/sso/sessions` | Account | List all active CLI SSO sessions (`id`, `name`, `deviceType`, `active`) |
| `DELETE` | `/api/auth/sso/sessions/:id` | Account | Delete an SSO session, immediately invalidating its token |

:::tabs
::tab{label="201 Created (sso/start)"}
```json title="201 Created — POST /api/auth/sso/start"
{
  "success": true,
  "requestId": "c07a63bc-7184-4e07-a2d9-d21e9430a77b",
  "pollSecret": "381fe1ac94189fa97554b3823f241713dd759d85de929506",
  "userCode": "94R7-74Y9",
  "verifyUrl": "http://localhost:3737/sso/approve?code=c07a63bc-7184-4e07-a2d9-d21e9430a77b",
  "sessionName": "Postman Probe CLI",
  "deviceType": "Windows",
  "expiresAt": "2026-12-18T00:27:27.553Z"
}
```
::tab{label="200 OK (poll — approved)"}
```json title="200 OK — GET /api/auth/sso/poll/:requestId (token delivered once)"
{
  "success": true,
  "status": "approved",
  "token": "a2c_sess_713e2e346530f301f5edf0b5c25f0343e9bf1467def41a38",
  "sessionId": "96e60cc9-40c7-4802-978a-1eabbb2adc11",
  "sessionName": "Postman Probe CLI",
  "deviceType": "Windows",
  "expiresAt": "2027-12-18T00:17:27.601Z",
  "user": {
    "id": 1,
    "principalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "username": "bishopemmy",
    "email": "bishopemmyred@gmail.com",
    "displayName": "Bishop Emmyred",
    "bio": null,
    "avatarUrl": null,
    "lastLoginAt": "2026-12-17T17:59:30.568Z",
    "createdAt": "2026-12-16T14:55:55.299Z"
  }
}
```
::tab{label="200 OK (poll — pending / consumed / denied)"}
```json title="200 OK — Pending"
{
  "success": true,
  "status": "pending",
  "expiresAt": "2026-12-18T00:27:27.553Z"
}
```
```json title="200 OK — Consumed (subsequent poll)"
{
  "success": true,
  "status": "consumed"
}
```
```json title="200 OK — Denied"
{
  "success": true,
  "status": "denied"
}
```
::tab{label="200 OK (approve / sessions)"}
```json title="200 OK — POST /api/auth/sso/request/:id/approve"
{
  "success": true,
  "status": "approved",
  "session": {
    "id": "96e60cc9-40c7-4802-978a-1eabbb2adc11",
    "name": "Postman Probe CLI",
    "deviceType": "Windows",
    "createdAt": "2026-12-18T00:17:27.601Z",
    "lastUsedAt": null,
    "expiresAt": "2027-12-18T00:17:27.601Z"
  }
}
```
```json title="200 OK — DELETE /api/auth/sso/sessions/:id"
{
  "success": true,
  "message": "SSO session deleted."
}
```
::tab{label="404 / 409 Errors"}
```json title="404 Not Found — Invalid request or poll secret"
{
  "success": false,
  "error": "SSO request not found or invalid poll secret."
}
```
```json title="409 Conflict — Already approved"
{
  "success": false,
  "error": "This SSO sign-on request is already approved."
}
```
:::
