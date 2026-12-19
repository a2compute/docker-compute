---
title: API Overview & WebSockets
description: Base URL, authentication headers, Postman collection, live-verified responses and errors, and real-time WebSocket events.
---

The A2Compute API is a JSON REST + Server-Sent Events + WebSocket server running on port `3813` by default.

## Base URL

```text title="Default Local Base URL"
http://localhost:3813
```

## Postman Collection

A complete, ready-to-import **Postman Collection v2.1** (13 folders, 106 endpoints, 296 live-captured success and error response examples) is included in the repository:

- `docs/postman/a2compute.postman_collection.json` — All endpoints with sample payloads and live-captured responses
- `docs/postman/a2compute.postman_environment.json` — Pre-configured local environment (`baseUrl = http://localhost:3813`)

Import both files in Postman, select the **A2Compute Local** environment, and set `apiKey` to your personal API key (`a2c_pk_...`) or session token (`a2c_sess_...`).

## Authentication

Pass a personal API key (`a2c_pk_...`), SSO long-lived token (`a2c_sess_...`), or login session token in either header (or via `?token=` query param for SSE/WebSocket clients):

```bash title="Authorization Header"
Authorization: Bearer <token-or-api-key>
```

```bash title="X-API-Key Header"
X-API-Key: a2c_pk_your_api_key
```

Agent principals with a registered Ed25519 public key can also authenticate per-request with `X-A2C-Key-Id`, `X-A2C-Timestamp`, `X-A2C-Nonce`, and `X-A2C-Signature` headers, or exchange a signed challenge via `POST /api/auth/challenge` and `POST /api/auth/verify`.

## Health & Readiness

:::endpoint{method="GET" path="/health" auth="Public"}
Returns server status and process uptime in seconds.
:::

```json title="200 OK"
{
  "status": "OK",
  "uptime": 1885.466859
}
```

:::endpoint{method="GET" path="/api/port-ready?port=6080" auth="Authenticated"}
HTTP-probes a non-privileged host port (`1024-65535`) to check whether a service is accepting connections. Invalid or privileged ports (`< 1024`) return `{ "success": true, "ready": false }`.
:::

:::endpoint{method="GET" path="/api/container/:identifier/ready?port=6080&type=desktop" auth="pc:view"}
Checks whether a container's VNC (`desktop`) or ttyd (`terminal`) port is ready and clears its `pending` flag once reachable. Requires `authenticate` + `requirePermission("pc:view")`, and any explicit `port` query value must be a non-privileged port (`1024-65535`).
:::

:::tabs
::tab{label="200 OK (Ready)"}
```json title="200 OK"
{
  "success": true,
  "ready": true
}
```
::tab{label="200 OK (Booting)"}
```json title="200 OK"
{
  "success": true,
  "ready": false
}
```
::tab{label="400 Bad Request"}
```json title="400 Bad Request — Invalid container identifier"
{
  "success": false,
  "error": "Invalid container identifier. Must be 1-64 chars: alphanumeric, underscore, or hyphen only."
}
```
:::

## Standard Error Responses

All failed requests return JSON with `success: false` and a descriptive `error` message (note: `/api/v1/computers/*` action errors include both `message` and `error` with the same string, and RBAC permission checks run before Docker lookup so unknown container names return `403 Forbidden`).

| HTTP Status | Meaning | Common Causes |
| --- | --- | --- |
| `400 Bad Request` | Validation error | Missing required body field, invalid container identifier, invalid port/cron/snapshot ID |
| `401 Unauthorized` | Auth required or invalid | Missing credentials, expired/revoked API key or session, bad password or Ed25519 challenge |
| `403 Forbidden` | Insufficient permissions | Missing per-PC scope (e.g. `pc:gui`, `pc:exec`, `pc:lifecycle`), unknown container name, collaborator attempting owner-only action |
| `404 Not Found` | Resource missing | Workspace, snapshot, schedule, invite, API key, or notification does not exist |
| `409 Conflict` | State conflict | Active GUI resource lock held by another principal, duplicate username/share, already-handled SSO request |
| `410 Gone` | Expired / exhausted resource | Invite link reached `maxUses` or expired, or expired CLI SSO request |
| `429 Too Many Requests` | Rate limited | Exceeded per-IP rate limit on auth (`40/min`), challenge (`30/min`), or invite acceptance (`20/min`) |
| `500 Internal Server Error` | Runtime/Docker failure | Docker daemon error (port already allocated, network already exists, missing path on `ls`/`docker cp`) |

:::tabs
::tab{label="401 Missing Auth"}
```json title="401 Unauthorized"
{
  "success": false,
  "error": "Authentication required. Supply a login session, API key, or signed public-key headers."
}
```
::tab{label="401 Invalid Key"}
```json title="401 Unauthorized"
{
  "success": false,
  "error": "Invalid, expired, or revoked API credentials."
}
```
::tab{label="403 Missing Scope"}
```json title="403 Forbidden — Per-PC RBAC"
{
  "success": false,
  "error": "Forbidden: \"pm_viewer_tmp\" lacks permission \"pc:gui\" on \"pmprobe1\"."
}
```
::tab{label="403 Collaborator"}
```json title="403 Forbidden — Fleet Resource Restricted"
{
  "success": false,
  "error": "Forbidden: Invited collaborator accounts cannot create or manage fleet resources."
}
```
::tab{label="403 Account Only"}
```json title="403 Forbidden — Non-Account Principal"
{
  "success": false,
  "error": "Forbidden: Sign in with a registered user account to access this resource."
}
```
::tab{label="429 Rate Limited"}
```json title="429 Too Many Requests"
{
  "success": false,
  "error": "Too many authentication attempts. Please wait a minute and retry."
}
```
:::

## Real-Time WebSocket Events & Container Stream Proxies

A2Compute exposes four authenticated WebSocket endpoints on the API server so every real-time stream works over both localhost and HTTPS reverse proxies / tunnels without exposing raw container ports:

- **`ws://localhost:3813/api/events`** — Live fleet event stream.
- **`ws://localhost:3813/api/container/:identifier/ssh`** — Interactive container terminal proxy to `ttyd` (uses WebSocket subprotocol `tty`, requires `pc:exec`).
- **`ws://localhost:3813/api/container/:identifier/vnc`** — Live desktop noVNC RFB WebSocket proxy (requires `pc:view`).
- **`ws://localhost:3813/api/container/:identifier/audio`** — Live container PCM audio stream proxy (requires `pc:view`).

All WebSocket endpoints enforce authentication during the HTTP upgrade handshake via `?token=` query parameter or `Authorization` / `x-api-key` headers. When authentication is enforced, missing or invalid credentials are rejected with `401 Unauthorized`, and callers lacking the required per-PC permission (`pc:exec` or `pc:view`) are rejected with `403 Forbidden`.

### Event Delivery Scoping (`/api/events`)

Events pushed over `/api/events` are strictly scoped per authorized principal/account rather than globally broadcast:

- **`notification:*`** — Delivered only to the intended recipient account/principal.
- **`workspace:*`** — Delivered only to the workspace owner (and system owner).
- **Container, schedule, snapshot, lock, and share events** — Delivered only to the resource owner or principals holding `pc:view` on the affected container.
- **`iam:updated`** — Delivered only to the target principal or principals holding `pc:iam:admin` on that container.

| Event Type | Description |
| --- | --- |
| `container:created` | A new desktop or terminal container was provisioned |
| `container:updated` | Lifecycle transition (`running`, `stopped`, `paused`, `restarted`, `restored`) |
| `container:deleted` | A container was removed |
| `workspace:created` / `updated` / `deleted` | Workspace changes |
| `snapshot:created` / `deleted` | Snapshot creation or deletion |
| `schedule:updated` | Schedule created, updated, deleted, or execution status changed |
| `share:created` / `updated` / `deleted` | Shared folder volume lifecycle changes |
| `lock:updated` / `lock:released` | Advisory resource lease acquired or released |
| `notification:created` / `updated` | New inbox notification or read/accepted/rejected state change |
| `iam:updated` | Permission grant, invite, or revocation change |
