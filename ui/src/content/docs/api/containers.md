---
title: Containers, Networks & Stats
description: Provision, inspect, control lifecycle, clone, run commands, manage networks, and stream telemetry for Docker sandboxes with live-captured responses.
---

Manage Docker desktop and terminal sandboxes, trigger lifecycle transitions, execute shell/Node.js commands, configure Docker networks, and read live CPU/RAM/network stats.

## List Accessible Containers

:::endpoint{method="GET" path="/api/containers" auth="Authenticated"}
Returns all owned and collaborator-shared containers visible to the caller, merged with live Docker status, ports, image (`a2compute-desktop` / `a2compute-terminal`), workspace ID, and resolved role/permissions.
:::

:::tabs
::tab{label="200 OK"}
```json title="200 OK — Desktop container entry"
{
  "success": true,
  "containers": [
    {
      "id": "c971c843-dd45-40af-a85c-03949ed3ef17",
      "numericId": 34,
      "dockerId": "aa4bfc8b4d1b",
      "name": "pmprobe1",
      "hostname": "localhost",
      "port": 6095,
      "termPort": 7095,
      "audioPort": 5065,
      "password": "vAQ1W6ak",
      "type": "desktop",
      "pending": false,
      "workspaceId": "2609375e-6396-4a10-82e8-01bd86020667",
      "ownerPrincipalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
      "uid": 1,
      "isOwner": true,
      "isCollab": false,
      "width": 1024,
      "height": 768,
      "geometry": "1024x768",
      "status": "running",
      "image": "a2compute-desktop",
      "myRole": "owner",
      "myPermissions": [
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
      ]
    }
  ]
}
```
::tab{label="401 Unauthorized"}
```json title="401 Unauthorized"
{
  "success": false,
  "error": "Authentication required. Supply a login session, API key, or signed public-key headers."
}
```
:::

## Create Container(s)

:::endpoint{method="POST" path="/api/start-container" auth="Owner / Account"}
Starts a single container on an explicit `port` and returns JSON. If `port` is omitted or `count > 1`, automatically streams creation via SSE (same as `/api/start-containers-batch`).
:::

:::endpoint{method="POST" path="/api/start-containers-batch" auth="Owner / Account"}
Creates `1` to `10` containers with automatic port allocation and streams each created container as a Server-Sent Event (`text/event-stream`).
:::

:::param{name="name" type="string" required="false"}
Name prefix for the created container(s).
:::

:::param{name="port" type="integer" required="false"}
Explicit host VNC port (`1-65535`). Omit for automatic free-port allocation.
:::

:::param{name="type" type="string" required="false" default="desktop"}
Runtime profile: `desktop` or `terminal`.
:::

:::param{name="width" type="integer" required="false" default="1024"}
Desktop screen width in pixels (ignored for `terminal`).
:::

:::param{name="height" type="integer" required="false" default="768"}
Desktop screen height in pixels (ignored for `terminal`).
:::

:::param{name="count" type="integer" required="false" default="1"}
Batch size between `1` and `10`.
:::

:::param{name="workspaceId" type="string" required="false"}
Target workspace UUID owned by the caller.
:::

:::tabs
::tab{label="200 OK (Single JSON)"}
```json title="200 OK — POST /api/start-container (with explicit port)"
{
  "success": true,
  "containerId": "aa4bfc8b4d1b9ba232c9f48624c9e7d4c966b9ea610af28fbd520119a00b31c3",
  "containers": [
    {
      "containerId": "aa4bfc8b4d1b9ba232c9f48624c9e7d4c966b9ea610af28fbd520119a00b31c3",
      "name": "pmprobe1",
      "port": 6095,
      "termPort": 7095,
      "audioPort": 5065,
      "password": "vAQ1W6ak",
      "type": "desktop",
      "width": 1024,
      "height": 768,
      "snapshotVolume": "a2compute_pmprobe1"
    }
  ],
  "message": "Container pmprobe1 started."
}
```
::tab{label="200 OK (Batch SSE)"}
```text title="200 OK — text/event-stream (POST /api/start-containers-batch)"
data: {"type":"container","data":{"uuid":"c13ed509-ff64-420c-83b3-13e11f42a425","id":35,"dockerId":"ed4716b6fd061af45e7c0087266c3e4b4301eb18af739c1d501ff31fc68282f0","name":"pmbatch","hostname":"localhost","port":6081,"termPort":7081,"audioPort":null,"password":"0tynOISs","type":"terminal","pending":true,"width":1024,"height":768,"workspaceId":"2609375e-6396-4a10-82e8-01bd86020667","snapshotVolume":"a2compute_pmbatch","ownerPrincipalId":"383ea3bb-2541-4a21-b070-ab54be2cf8cc","uid":1,"updatedAt":"2026-12-18T00:17:30.543Z","createdAt":"2026-12-18T00:17:30.543Z"}}

data: {"type":"done","total":1}
```
::tab{label="200 OK (Batch Error SSE)"}
```text title="200 OK — SSE Validation Error Event"
data: {"type":"error","error":"Invalid count. Must be between 1 and 10."}
```
::tab{label="400 Bad Request"}
```json title="400 Bad Request — Invalid Port"
{
  "success": false,
  "error": "Invalid port. Must be 1-65535."
}
```
::tab{label="403 Forbidden"}
```json title="403 Forbidden — Collaborator Restricted"
{
  "success": false,
  "error": "Forbidden: Invited collaborator accounts cannot create or manage fleet resources."
}
```
:::

## Lifecycle & Cloning Endpoints

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `POST` | `/api/container/:identifier/start` | `pc:lifecycle` | Start a stopped container or unpause a paused one |
| `POST` | `/api/container/:identifier/stop` | `pc:lifecycle` | Gracefully stop a running container |
| `POST` | `/api/container/:identifier/pause` | `pc:lifecycle` | Freeze container processes in memory |
| `POST` | `/api/container/:identifier/unpause` | `pc:lifecycle` | Resume a paused container |
| `POST` | `/api/container/:identifier/restart` | `pc:lifecycle` | Restart a container |
| `DELETE` | `/api/container/:identifier` | Owner + `pc:lifecycle` | Remove container (retains snapshot volume unless `?all=true`) |
| `POST` | `/api/container/clone` | Owner / Account | Clone a source container (`{ source, name, port?, modelType?, workspaceId? }`) |

:::tabs
::tab{label="200 OK (start)"}
```json title="200 OK — Started from exited"
{
  "success": true,
  "action": "started",
  "message": "Container pmbatch resumed successfully (was: exited).",
  "state": "exited"
}
```
```json title="200 OK — Already running"
{
  "success": true,
  "action": "already_running",
  "message": "Container pmbatch is already running.",
  "state": "running"
}
```
::tab{label="200 OK (pause / unpause / stop / restart)"}
```json title="200 OK — Pause"
{
  "success": true,
  "message": "Container pmbatch paused successfully."
}
```
```json title="200 OK — Unpause"
{
  "success": true,
  "action": "unpaused",
  "message": "Container pmbatch resumed successfully (was: paused).",
  "state": "paused"
}
```
```json title="200 OK — Stop"
{
  "success": true,
  "message": "Container stopped successfully."
}
```
```json title="200 OK — Restart"
{
  "success": true,
  "message": "Container restarted successfully."
}
```
::tab{label="200 OK (DELETE)"}
```json title="200 OK — Default (snapshot volume retained)"
{
  "success": true,
  "message": "Container pmclonedst-clone-1797553389484 removed successfully. Snapshot volume retained (use --all to remove volumes).",
  "deletedVolumes": [],
  "volumesRetained": true
}
```
```json title="200 OK — With ?all=true (volumes deleted)"
{
  "success": true,
  "message": "Container pmbatch removed successfully. Deleted attached volume(s): a2compute_pmbatch.",
  "deletedVolumes": [
    "a2compute_pmbatch"
  ],
  "volumesRetained": false
}
```
::tab{label="200 OK (clone)"}
```json title="200 OK — POST /api/container/clone"
{
  "success": true,
  "message": "Container cloned as \"pmclonedst-clone-1797553389484\".",
  "data": {
    "uuid": "c9b978fd-4727-4e23-b01a-522d8b29ab4e",
    "width": 1024,
    "height": 768,
    "id": 37,
    "dockerId": "9ddaaaea270c74651747365da5b9e4e871e2bb406489d8ab2c2bbc5a0799d9d0",
    "name": "pmclonedst-clone-1797553389484",
    "hostname": "localhost",
    "port": 6099,
    "termPort": 7099,
    "audioPort": 5069,
    "password": "ADFmN2yC",
    "type": "desktop",
    "pending": true,
    "workspaceId": null,
    "snapshotVolume": "a2compute_pmclonedst-clone-1797553389484",
    "ownerPrincipalId": "383ea3bb-2541-4a21-b070-ab54be2cf8cc",
    "uid": 1,
    "updatedAt": "2026-12-18T00:23:10.269Z",
    "createdAt": "2026-12-18T00:23:10.269Z"
  }
}
```
::tab{label="400 / 403 / 500 Errors"}
```json title="400 Bad Request — Clone missing fields"
{
  "success": false,
  "error": "Source container and new container name are required."
}
```
```json title="403 Forbidden — Missing pc:lifecycle or Unknown PC"
{
  "success": false,
  "error": "Forbidden: \"bishopemmy\" lacks permission \"pc:lifecycle\" on \"nonexistent_pc_99\"."
}
```
```json title="500 Internal Server Error — Port already allocated"
{
  "success": false,
  "error": "docker: Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint pmclone-clone-1797553152832 (bb7834b533c2e0963127d96d7663c592af0fc6fa196d2054b7729b9783ba7d1d): Bind for 0.0.0.0:7081 failed: port is already allocated\n\nRun 'docker run --help' for more information"
}
```
:::

## Execution, Stats, Logs & History

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `POST` | `/api/container/:identifier/bash` | `pc:exec` | Run a Bash command (`{ "command": "..." }`) |
| `POST` | `/api/container/:identifier/streambash` | `pc:exec` | Stream live Bash stdout/stderr/exit over SSE (`text/event-stream`) |
| `POST` | `/api/container/:identifier/exec` | `pc:exec` | Execute a Node.js snippet (`{ "code": "..." }`) |
| `GET` | `/api/container/:identifier/stats` | `pc:view` | Live CPU, memory, network I/O, block I/O, and PID snapshot |
| `GET` | `/api/container/:identifier/logs/stream` | `pc:view` | Live `docker logs --follow` stream over SSE (`?tail=80`, max `500`; supports `?token=<token>` for browser `EventSource` auth) |
| `GET` | `/api/container/:identifier/history` | `pc:view` | Per-PC SQLite audit log (`?tail=20&head=...`) |

:::tabs
::tab{label="200 OK (bash)"}
```json title="200 OK — exitCode 0"
{
  "success": true,
  "stdout": "Linux\nroot\n",
  "stderr": "",
  "exitCode": 0
}
```
```json title="200 OK — Non-zero exitCode (127)"
{
  "success": false,
  "stdout": "",
  "stderr": "/bin/bash: line 1: nonexistent_cmd_xyz: command not found\n",
  "exitCode": 127
}
```
::tab{label="200 OK (streambash SSE)"}
```text title="200 OK — text/event-stream"
data: {"type":"stdout","chunk":"line1\nline2\n"}

data: {"type":"exit","code":0}
```
::tab{label="200 OK (stats)"}
```json title="200 OK — GET /api/container/:identifier/stats"
{
  "success": true,
  "stats": {
    "cpu": "215.29%",
    "mem": "379MiB / 7.467GiB",
    "memPerc": "4.96%",
    "netIO": "4.51kB / 96.5kB",
    "blockIO": "93.4MB / 235MB",
    "pids": "217"
  }
}
```
::tab{label="200 OK (logs SSE)"}
```text title="200 OK — text/event-stream (GET /logs/stream)"
data: {"line":"2026-12-18T00:17:34.760884871Z ","stream":"stdout"}

data: {"line":"2026-12-18T00:17:34.760925299Z New Xtigervnc server 'pmprobe1:99 (root)' on port 5999 for display :99.","stream":"stdout"}

data: {"line":"2026-12-18T00:17:34.760929467Z Use xtigervncviewer -SecurityTypes VncAuth -passwd /tmp/tigervnc.QizjIT/passwd :99 to connect to the VNC server.","stream":"stdout"}

data: {"line":"2026-12-18T00:17:34.760932954Z ","stream":"stdout"}

data: {"line":"2026-12-18T00:19:15.210806069Z [2026-12-18 00:19:15] ✅ Xtigervnc running (PID 90), waiting for session to end...","stream":"stdout"}
```
::tab{label="200 OK (history)"}
```json title="200 OK — GET /api/container/:identifier/history"
{
  "success": true,
  "history": [
    {
      "id": 14,
      "timestamp": "2026-12-18T00:19:36.653Z",
      "activity_type": "bash",
      "agent": "bishopemmy (user)",
      "command": "",
      "output": "",
      "exit_code": 0
    },
    {
      "id": 15,
      "timestamp": "2026-12-18T00:19:37.067Z",
      "activity_type": "python",
      "agent": "bishopemmy (user)",
      "command": "import sys; print(sys.version.split()[0])",
      "output": "3.12.3",
      "exit_code": 0
    },
    {
      "id": 16,
      "timestamp": "2026-12-18T00:19:37.245Z",
      "activity_type": "python",
      "agent": "bishopemmy (user)",
      "command": "",
      "output": "",
      "exit_code": 0
    }
  ]
}
```
::tab{label="400 / 401 / 403 Errors"}
```json title="400 Bad Request — Missing command"
{
  "success": false,
  "error": "Command is required."
}
```
```json title="400 Bad Request — Invalid tail param"
{
  "success": false,
  "error": "--tail must be a positive integer"
}
```
```json title="401 Unauthorized — Missing or invalid credentials"
{
  "success": false,
  "error": "Authentication required. Supply a login session, API key, or signed public-key headers."
}
```
```json title="403 Forbidden — Stats on unknown or unauthorized container"
{
  "success": false,
  "error": "Forbidden: \"bishopemmy\" lacks permission \"pc:view\" on \"nonexistent_pc_99\"."
}
```
:::

## Docker Networks

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/networks` | Owner / Account | List Docker networks and owned connected containers (running & stopped) |
| `POST` | `/api/networks` | Owner / Account | Create a network (`{ "name": "pmprobenet", "driver": "bridge" }`) |
| `DELETE` | `/api/networks/:name` | Owner / Account | Remove an unused Docker network |
| `POST` | `/api/networks/:name/connect` | Owner / Account | Connect an owned container (`{ "container": "pmprobe1" }`) |
| `POST` | `/api/networks/:name/disconnect` | Owner / Account | Disconnect an owned container (`{ "container": "pmprobe1" }`) |

:::tabs
::tab{label="200 OK (GET /api/networks)"}
```json title="200 OK"
{
  "success": true,
  "networks": [
    {
      "id": "52b526a135fb",
      "name": "pmprobenet",
      "driver": "bridge",
      "scope": "local",
      "internal": false,
      "subnet": "172.19.0.0/16",
      "gateway": "172.19.0.1",
      "containers": [
        {
          "id": "aa4bfc8b4d1b",
          "name": "pmprobe1",
          "ipv4": "172.19.0.2/16",
          "ipv6": null,
          "mac": "be:ca:48:3b:23:15",
          "status": "running"
        }
      ]
    }
  ]
}
```
::tab{label="200 OK (create / connect / delete)"}
```json title="200 OK — Network Created"
{
  "success": true,
  "message": "Network \"pmprobenet\" created."
}
```
```json title="200 OK — Container Connected"
{
  "success": true,
  "message": "\"pmprobe1\" connected to \"pmprobenet\"."
}
```
```json title="200 OK — Network Removed"
{
  "success": true,
  "message": "Network \"pmprobenet\" removed."
}
```
::tab{label="400 / 500 Errors"}
```json title="400 Bad Request — Missing name"
{
  "success": false,
  "error": "name is required"
}
```
```json title="500 Internal Server Error — Network already exists"
{
  "success": false,
  "error": "Error response from daemon: network with name pmprobenet already exists"
}
```
:::
