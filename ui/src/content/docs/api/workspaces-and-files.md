---
title: Workspaces & Files
description: Manage workspaces, assign containers, and list, upload, download, or remove files inside containers with live-captured responses and errors.
---

Organize containers into isolated workspaces and read or write files directly inside any sandbox filesystem.

## Workspaces

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/workspaces` | Authenticated | List workspaces owned by the authenticated account (collaborators get `restricted: true`) |
| `POST` | `/api/workspaces` | Owner / Account | Create a new workspace (`{ "name": "Postman Probe WS", "icon": null }`) |
| `GET` | `/api/workspaces/:id` | Owner / Account | Fetch a single workspace and its `containers` array |
| `PATCH` | `/api/workspaces/:id` | Owner / Account | Rename or update `icon` on an owned workspace |
| `DELETE` | `/api/workspaces/:id` | Owner / Account | Force-remove all containers in the workspace and delete it |
| `GET` | `/api/workspaces/:id/containers` | Owner / Account | List container DB records assigned to the workspace |
| `POST` | `/api/workspaces/:id/containers` | Owner / Account | Assign an owned container (`{ "containerId": "pmprobe1" }`) to the workspace |
| `DELETE` | `/api/workspaces/:id/containers/:cid` | Owner / Account | Detach a container (by `uuid`) from the workspace |

:::note Per-Account Tenant Isolation
Workspaces are strictly isolated per account owner (`uid` / `ownerPrincipalId`). Cross-account reads or mutations return `403 Forbidden` with `"Forbidden: You do not own this workspace."` (or `"Forbidden: You do not own this container."` when attempting to assign another account's container).
:::

:::tabs
::tab{label="200 OK (GET list)"}
```json title="200 OK — GET /api/workspaces"
{
  "success": true,
  "workspaces": [
    {
      "id": "b19ee0ab-4dc4-4b58-9565-cd51092fdbaf",
      "name": "Bace",
      "icon": null,
      "ownerPrincipalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
      "uid": 1,
      "containerCount": 2,
      "createdAt": "2026-12-16T14:55:55.309Z"
    },
    {
      "id": "2609375e-6396-4a10-82e8-01bd86020667",
      "name": "Postman Probe WS",
      "icon": null,
      "ownerPrincipalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
      "uid": 1,
      "containerCount": 0,
      "createdAt": "2026-12-18T00:17:27.738Z"
    }
  ]
}
```
::tab{label="200 OK (Collaborator)"}
```json title="200 OK — Restricted Collaborator"
{
  "success": true,
  "workspaces": [],
  "restricted": true
}
```
::tab{label="201 Created (POST)"}
```json title="201 Created — POST /api/workspaces"
{
  "success": true,
  "workspace": {
    "id": "2609375e-6396-4a10-82e8-01bd86020667",
    "name": "Postman Probe WS",
    "icon": null,
    "ownerPrincipalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "uid": 1,
    "updatedAt": "2026-12-18T00:17:27.738Z",
    "createdAt": "2026-12-18T00:17:27.738Z"
  }
}
```
::tab{label="200 OK (GET / PATCH / DELETE)"}
```json title="200 OK — GET /api/workspaces/:id"
{
  "success": true,
  "workspace": {
    "id": "2609375e-6396-4a10-82e8-01bd86020667",
    "name": "Postman Probe WS",
    "icon": null,
    "ownerPrincipalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "uid": 1,
    "createdAt": "2026-12-18T00:17:27.738Z",
    "updatedAt": "2026-12-18T00:17:27.738Z",
    "containers": []
  }
}
```
```json title="200 OK — DELETE /api/workspaces/:id"
{
  "success": true,
  "message": "Workspace \"Postman Probe WS Renamed\" deleted."
}
```
::tab{label="400 / 403 / 404 Errors"}
```json title="400 Bad Request — Missing name"
{
  "success": false,
  "error": "name is required"
}
```
```json title="403 Forbidden — Collaborator Restricted"
{
  "success": false,
  "error": "Forbidden: Invited collaborator accounts cannot create or manage fleet resources."
}
```
```json title="403 Forbidden — Cross-Account Workspace Access"
{
  "success": false,
  "error": "Forbidden: You do not own this workspace."
}
```
```json title="403 Forbidden — Cross-Account Container Assignment"
{
  "success": false,
  "error": "Forbidden: You do not own this container."
}
```
```json title="404 Not Found — Workspace Missing"
{
  "success": false,
  "error": "Workspace not found"
}
```
:::

## Container Files API

All file routes are mounted under `/api/container/:identifier/files`. Every container path is validated by `validateContainerPath` (rejecting empty paths, paths longer than `4096` characters, and NUL/CR/LF control characters) and executed via shell-free Docker argument arrays (`docker exec` / `docker cp`).

:::endpoint{method="GET" path="/api/container/:identifier/files/list?path=/root" auth="pc:files:read"}
Runs `ls -la` inside the container and returns the raw directory listing string in `files`.
:::

:::endpoint{method="POST" path="/api/container/:identifier/files/upload" auth="pc:files:write"}
Uploads `{ "path": "/root/probe.txt", "content": "...", "encoding": "utf-8" }` (`base64` supported for binaries) into the container via `docker cp`.
:::

:::endpoint{method="GET" path="/api/container/:identifier/files/download?path=/root/probe.txt" auth="pc:files:read"}
Copies a file out of the container and returns it as a base64-encoded JSON payload (`content`, `encoding`, `filename`).
:::

:::endpoint{method="DELETE" path="/api/container/:identifier/files?path=/root/probe.txt" auth="pc:files:write"}
Deletes a file or directory inside the container via `rm -rf`.
:::

```bash title="Download a File via cURL"
curl "http://localhost:3813/api/container/pmprobe1/files/download?path=/root/probe.txt" \
  -H "Authorization: Bearer a2c_pk_..."
```

:::tabs
::tab{label="200 OK (list)"}
```json title="200 OK — GET /files/list"
{
  "success": true,
  "files": "total 108\ndrwx------ 1 root root 4096 Dec 18 00:19 .\ndrwxr-xr-x 1 root root 4096 Dec 18 00:19 ..\n-rw-r--r-- 1 root root 3106 Apr 22  2024 .bashrc\ndrwx------ 1 root root 4096 Dec 18 00:19 .cache\ndrwxr-xr-x 1 root root 4096 Dec 18 00:19 .config\ndrwx------ 3 root root 4096 Dec 18 00:19 .dbus\ndrwxr-xr-x 1 root root 4096 Dec 17 19:56 Desktop\ndrwxr-xr-x 2 root root 4096 Dec 18 00:19 Documents\ndrwxr-xr-x 2 root root 4096 Dec 18 00:19 Downloads\ndrwx------ 3 root root 4096 Dec 18 00:19 .gnupg\ndrwx------ 2 root root 4096 Dec 18 00:19 .gvfs\n-rw------- 1 root root  318 Dec 18 00:19 .ICEauthority\ndrwx------ 3 root root 4096 Dec 18 00:19 .local\ndrwxr-xr-x 2 root root 4096 Dec 18 00:19 Music\ndrwxr-xr-x 2 root root 4096 Dec 18 00:19 Pictures\n-rwxr-xr-x 1 root root   21 Dec 18 00:19 probe.txt\n-rw-r--r-- 1 root root  161 Apr 22  2024 .profile\ndrwxr-xr-x 2 root root 4096 Dec 18 00:19 Public\ndrwx------ 2 root root 4096 Dec 17 19:39 .ssh\ndrwxr-xr-x 2 root root 4096 Dec 18 00:19 Templates\ndrwxr-xr-x 2 root root 4096 Dec 18 00:19 Videos\ndrwxr-xr-x 1 root root 4096 Dec 18 00:17 .vnc\n-rw------- 1 root root  104 Dec 18 00:17 .Xauthority\n"
}
```
::tab{label="200 OK (upload / delete)"}
```json title="200 OK — POST /files/upload"
{
  "success": true,
  "message": "File uploaded successfully."
}
```
```json title="200 OK — DELETE /files"
{
  "success": true,
  "message": "File or directory deleted successfully."
}
```
::tab{label="200 OK (download)"}
```json title="200 OK — GET /files/download"
{
  "success": true,
  "content": "SGVsbG8gZnJvbSBBMkNvbXB1dGUh",
  "encoding": "base64",
  "filename": "probe.txt"
}
```
::tab{label="400 Bad Request"}
```json title="400 Bad Request — List invalid path"
{
  "success": false,
  "error": "Invalid container path."
}
```
```json title="400 Bad Request — Upload missing or invalid path/content"
{
  "success": false,
  "error": "Valid path and content are required."
}
```
```json title="400 Bad Request — Download/Delete missing or invalid path"
{
  "success": false,
  "error": "Valid path is required."
}
```
::tab{label="500 Docker Errors"}
```json title="500 Internal Server Error — Directory missing (list)"
{
  "success": false,
  "error": "ls: cannot access '/nonexistent_dir_99': No such file or directory"
}
```
```json title="500 Internal Server Error — File missing (download; upload errors use \"Upload error: ...\")"
{
  "success": false,
  "error": "Download error: Error response from daemon: Could not find the file /root/missing_99.txt in container pmprobe1"
}
```
:::
