---
title: Computer Actions
description: Drive screenshots, mouse, keyboard, bash, and Python execution via /api/v1/computers with live-captured responses and errors.
---

All computer-use endpoints are mounted under `/api/v1/computers/:id`, where `:id` can be either the container's **name**, **UUID**, or **Docker ID**.

:::note GUI Lock, RBAC & Error Format
Every mouse and keyboard endpoint enforces the advisory `gui` resource lock — if another principal holds the lock, the API returns `409 Conflict` with both `message` and `error` fields. Because IAM permission middleware runs before Docker container lookup, requesting a non-existent container returns `403 Forbidden`.
:::

## Take Screenshot

:::endpoint{method="GET" path="/api/v1/computers/:id/screenshot" auth="pc:view"}
Captures the current X11 desktop framebuffer, saves it under `/uploads/screenshots/`, and returns its public PNG URL.
:::

```bash title="cURL"
curl http://localhost:3813/api/v1/computers/pmprobe1/screenshot \
  -H "Authorization: Bearer a2c_pk_..."
```

:::tabs
::tab{label="200 OK"}
```json title="200 OK — Screenshot Captured"
{
  "success": true,
  "message": "Screenshot taken",
  "data": {
    "success": true,
    "computerId": "pmprobe1",
    "image": "http://localhost:3813/screenshots/screenshot_pmprobe1_1797553170512.png",
    "timestamp": "2026-12-18T00:19:31.894Z"
  }
}
```
::tab{label="401 Unauthorized"}
```json title="401 Unauthorized"
{
  "success": false,
  "error": "Authentication required. Supply a login session, API key, or signed public-key headers."
}
```
::tab{label="403 Forbidden"}
```json title="403 Forbidden — Missing pc:view or Unknown PC"
{
  "success": false,
  "error": "Forbidden: \"bishopemmy\" lacks permission \"pc:view\" on \"nonexistent_pc_99\"."
}
```
:::

## Mouse Click & Movement

:::endpoint{method="POST" path="/api/v1/computers/:id/click" auth="pc:gui"}
Dispatches a mouse click at `(x, y)`.
:::

:::param{name="x" type="integer" required="true"}
Horizontal pixel coordinate from the left edge of the desktop.
:::

:::param{name="y" type="integer" required="true"}
Vertical pixel coordinate from the top edge of the desktop.
:::

:::param{name="button" type="string" required="false" default="left"}
Mouse button to click: `left`, `right`, or `middle`.
:::

```bash title="Click Example"
curl -X POST http://localhost:3813/api/v1/computers/pmprobe1/click \
  -H "Authorization: Bearer a2c_pk_..." \
  -H "Content-Type: application/json" \
  -d '{"x": 420, "y": 64, "button": "left"}'
```

:::tabs
::tab{label="200 OK (click)"}
```json title="200 OK"
{
  "success": true,
  "message": "Click executed",
  "data": {
    "success": true,
    "action": "click",
    "computerId": "pmprobe1",
    "x": 420,
    "y": 64,
    "button": "left"
  }
}
```
::tab{label="403 Forbidden"}
```json title="403 Forbidden — Missing pc:gui"
{
  "success": false,
  "error": "Forbidden: \"pm_viewer_tmp\" lacks permission \"pc:gui\" on \"pmprobe1\"."
}
```
::tab{label="409 Conflict (GUI Locked)"}
```json title="409 Conflict — Locked by Another Principal"
{
  "success": false,
  "message": "Resource \"gui\" on \"pmprobe1\" is locked by pm_ed_agent_tmp until 2026-12-18T00:22:45.014Z.",
  "error": "Resource \"gui\" on \"pmprobe1\" is locked by pm_ed_agent_tmp until 2026-12-18T00:22:45.014Z."
}
```
:::

### Additional Mouse Endpoints

All share the same `pc:gui` permission, `403` / `409` error contracts, and `{ success, message, data }` envelope:

- `POST /api/v1/computers/:id/mousemove` (alias: `/move`) — `{ "x": 640, "y": 360 }`
- `POST /api/v1/computers/:id/mousedown` — `{ "x": 200, "y": 200, "button": "left" }`
- `POST /api/v1/computers/:id/mouseup` — `{ "x": 520, "y": 420, "button": "left" }`
- `POST /api/v1/computers/:id/scroll` — `{ "x": 500, "y": 400, "direction": "down", "amount": 3 }`
- `POST /api/v1/computers/:id/drag` — `{ "startX": 200, "startY": 200, "endX": 400, "endY": 300, "button": "left" }`

:::tabs
::tab{label="200 OK (mousemove)"}
```json title="200 OK"
{
  "success": true,
  "message": "Mouse moved",
  "data": {
    "success": true,
    "action": "mousemove",
    "computerId": "pmprobe1",
    "x": 640,
    "y": 360
  }
}
```
::tab{label="200 OK (scroll)"}
```json title="200 OK"
{
  "success": true,
  "message": "Scroll executed",
  "data": {
    "success": true,
    "action": "scroll",
    "computerId": "pmprobe1",
    "x": 500,
    "y": 400,
    "direction": "down",
    "amount": 3
  }
}
```
::tab{label="200 OK (drag)"}
```json title="200 OK"
{
  "success": true,
  "message": "Drag executed",
  "data": {
    "success": true,
    "action": "drag",
    "computerId": "pmprobe1",
    "startX": 200,
    "startY": 200,
    "endX": 400,
    "endY": 300,
    "button": "left"
  }
}
```
::tab{label="200 OK (mousedown)"}
```json title="200 OK"
{
  "success": true,
  "message": "Mouse button pressed",
  "data": {
    "success": true,
    "action": "mousedown",
    "computerId": "pmprobe1",
    "x": 200,
    "y": 200,
    "button": "left"
  }
}
```
::tab{label="200 OK (mouseup)"}
```json title="200 OK"
{
  "success": true,
  "message": "Mouse button released",
  "data": {
    "success": true,
    "action": "mouseup",
    "computerId": "pmprobe1",
    "x": 520,
    "y": 420,
    "button": "left"
  }
}
```
:::

## Keyboard Input

:::endpoint{method="POST" path="/api/v1/computers/:id/type" auth="pc:gui"}
Types a literal string (`{ "text": "hello" }`) into the currently focused window.
:::

:::endpoint{method="POST" path="/api/v1/computers/:id/key" auth="pc:gui"}
Presses a single key or modifier combo via `{ "key": "Escape" }` or `{ "keys": ["ctrl", "l"] }`.
:::

:::tabs
::tab{label="200 OK (type)"}
```json title="200 OK"
{
  "success": true,
  "message": "Text typed",
  "data": {
    "success": true,
    "action": "type",
    "computerId": "pmprobe1",
    "text": "hello"
  }
}
```
::tab{label="200 OK (key)"}
```json title="200 OK"
{
  "success": true,
  "message": "Key sent",
  "data": {
    "success": true,
    "action": "key",
    "computerId": "pmprobe1",
    "key": "Escape"
  }
}
```
::tab{label="403 Forbidden"}
```json title="403 Forbidden — Missing pc:gui"
{
  "success": false,
  "error": "Forbidden: \"pm_viewer_tmp\" lacks permission \"pc:gui\" on \"pmprobe1\"."
}
```
::tab{label="409 Conflict (GUI Locked)"}
```json title="409 Conflict"
{
  "success": false,
  "message": "Resource \"gui\" on \"pmprobe1\" is locked by pm_ed_agent_tmp until 2026-12-18T00:22:45.014Z.",
  "error": "Resource \"gui\" on \"pmprobe1\" is locked by pm_ed_agent_tmp until 2026-12-18T00:22:45.014Z."
}
```
:::

## Bash & Python Execution

:::endpoint{method="POST" path="/api/v1/computers/:id/bash" auth="pc:exec"}
Executes a shell command (`{ "command": "echo a2compute" }`) inside the container and returns combined trimmed `output` and `exitCode`.
:::

:::endpoint{method="POST" path="/api/v1/computers/:id/python" auth="pc:exec"}
Executes a Python 3 snippet (`{ "code": "..." }` or `{ "command": "..." }`) inside the container. Also aliased at `/api/v1/computers/:id/python_exec`.
:::

:::tabs
::tab{label="200 OK (bash)"}
```json title="200 OK"
{
  "success": true,
  "message": "Command executed",
  "data": {
    "success": true,
    "computerId": "pmprobe1",
    "command": "echo a2compute",
    "output": "a2compute",
    "exitCode": 0
  }
}
```
::tab{label="200 OK (python)"}
```json title="200 OK"
{
  "success": true,
  "message": "Python executed",
  "data": {
    "success": true,
    "computerId": "pmprobe1",
    "code": "import sys; print(sys.version.split()[0])",
    "output": "3.12.3",
    "exitCode": 0
  }
}
```
::tab{label="200 OK (Empty bash)"}
```json title="200 OK — Empty command returns data.success: false"
{
  "success": true,
  "message": "Command executed",
  "data": {
    "success": false,
    "computerId": "pmprobe1",
    "error": "command is required",
    "output": ""
  }
}
```
::tab{label="200 OK (Empty python)"}
```json title="200 OK — Empty code returns data.success: false"
{
  "success": true,
  "message": "Python executed",
  "data": {
    "success": false,
    "computerId": "pmprobe1",
    "error": "code or command is required",
    "output": ""
  }
}
```
::tab{label="403 Forbidden"}
```json title="403 Forbidden — Missing pc:exec"
{
  "success": false,
  "error": "Forbidden: \"pm_viewer_tmp\" lacks permission \"pc:exec\" on \"pmprobe1\"."
}
```
:::
