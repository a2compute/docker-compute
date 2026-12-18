# A2Compute Postman Collection

Import-ready Postman v2.1 collection and environment for the **A2Compute HTTP API** (`106` endpoints, `296` saved success & error responses across `13` folders).

All saved response payloads and error formats were captured directly against a live running A2Compute API server (`http://localhost:3813`).

## Files

- `a2compute.postman_collection.json` — Postman Collection v2.1 with all 106 endpoints and 296 saved examples.
- `a2compute.postman_environment.json` — Postman Environment with `baseUrl`, `apiKey`, `containerName`, `workspaceId`, `snapshotId`, `scheduleId`, `networkName`, `shareName`, `principalId`, `inviteToken`, and `notificationId`.

## Quick Start

1. Open **Postman** and click **Import**.
2. Drag and drop both `a2compute.postman_collection.json` and `a2compute.postman_environment.json`.
3. Select the **A2Compute Local** environment in the top-right environment picker.
4. Paste your A2Compute API key (`a2c_pk_...`) or session token (`a2c_sess_...`) into the `apiKey` environment variable.
5. Run `01. Health & Readiness -> Health Check` and `02. Auth, Profile, API Keys & CLI SSO -> Who Am I` to verify connectivity.

## Folders Covered

- **01. Health & Readiness** (3 endpoints)
- **02. Auth, Profile, API Keys & CLI SSO** (22 endpoints)
- **03. Workspaces** (8 endpoints)
- **04. Containers, Lifecycle, Exec, Stats & History** (16 endpoints)
- **05. Computer Use (/api/v1/computers)** (11 endpoints)
- **06. Files** (4 endpoints)
- **07. Snapshots & Restore** (5 endpoints)
- **08. Schedules & Cron** (7 endpoints)
- **09. Networks** (5 endpoints)
- **10. Shared Folders** (5 endpoints)
- **11. IAM, Access Grants & Invite Links** (9 endpoints)
- **12. Resource Locks** (3 endpoints)
- **13. Direct User Invites & Notifications** (8 endpoints)

## Notes on Live-Captured Behaviors

- **Real permission scopes (11 total)**: `pc:view`, `pc:gui`, `pc:exec`, `pc:files:read`, `pc:files:write`, `pc:snapshots:read`, `pc:snapshots:write`, `pc:snapshots:restore`, `pc:snapshots:delete`, `pc:lifecycle`, `pc:iam:admin`.
- **IAM runs before Docker lookup**: calling `/api/container/:name/*` or `/api/v1/computers/:id/*` with an unknown container name returns `403 Forbidden` (lacks permission on that container).
- **Computer Use empty input**: `POST /api/v1/computers/:id/bash` and `/python` with an empty command return `200 OK` with `data.success: false`.
- **Irreversible account/cross-user flows**: `POST /api/auth/register` (201), `POST /api/auth/login` (200), `POST /api/auth/change-password` (200), `POST /api/container/:name/user-invites` (201), `DELETE /api/container/:name/user-invites/:id` (200), and `POST /api/notifications/:id/read|accept|reject` (200) use the live-captured `user`, `workspace`, and `roles` DTO shapes, while all of their error responses (`400`, `401`, `404`, `409`) are verbatim live captures.
