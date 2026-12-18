---
title: PC Schedules & Cron
description: Create, update, validate, manually trigger, and audit cron and interval automation jobs for containers with live-captured responses and errors.
---

Schedule container startup, Bash/Python/Node code execution, and automatic shutdowns over HTTP.

## List Schedules

:::endpoint{method="GET" path="/api/container/:identifier/schedules" auth="pc:view"}
Returns all schedules configured for the container, ordered newest first, including `nextRunAt`, `pendingShutdownAt`, `lastStatus`, and `runCount`.
:::

:::tabs
::tab{label="200 OK"}
```json title="200 OK"
{
  "success": true,
  "schedules": [
    {
      "id": "83af6cc2-ff2a-4a05-ad55-6832c35bf622",
      "containerName": "pmprobe1",
      "name": "Probe Echo Job",
      "enabled": true,
      "scheduleType": "cron",
      "cronExpression": "30 2 * * *",
      "intervalMinutes": null,
      "runAt": null,
      "shutdownAt": null,
      "shutdownAfterMinutes": null,
      "codeLanguage": "bash",
      "code": "echo scheduled-ok",
      "shutdownAfterCode": false,
      "nextRunAt": "2026-12-18T02:30:00.000Z",
      "pendingShutdownAt": null,
      "lastRunAt": null,
      "lastStatus": "idle",
      "lastExitCode": null,
      "lastOutput": null,
      "lastError": null,
      "runCount": 0,
      "createdAt": "2026-12-18T00:20:18.486Z",
      "updatedAt": "2026-12-18T00:20:18.486Z"
    }
  ]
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

## Create Schedule

:::endpoint{method="POST" path="/api/container/:identifier/schedules" auth="pc:lifecycle (+ pc:exec for code)"}
Creates a new one-time, interval, or 5-field cron schedule for the container.
:::

:::param{name="name" type="string" required="true"}
Descriptive name for the schedule (1–100 characters).
:::

:::param{name="scheduleType" type="string" required="true" default="once"}
Recurrence mode: `once`, `interval`, or `cron`.
:::

:::param{name="cronExpression" type="string" required="false"}
5-field cron expression (`minute hour dom month dow`), required when `scheduleType` is `cron`.
:::

:::param{name="intervalMinutes" type="integer" required="false"}
Repeat interval in minutes (`>= 1`), required when `scheduleType` is `interval`.
:::

:::param{name="runAt" type="string (ISO 8601)" required="false"}
Start date/time for `once` schedules (or initial start for `interval` schedules).
:::

:::param{name="shutdownAt" type="string (ISO 8601)" required="false"}
Optional fixed shutdown timestamp for `once` schedules (also supports standalone shutdowns when `runAt` is omitted).
:::

:::param{name="shutdownAfterMinutes" type="integer" required="false"}
Optional automatic shutdown delay in minutes after each start.
:::

:::param{name="codeLanguage" type="string" required="false" default="none"}
Code runtime executed once the PC is running: `none`, `bash`, `python`, or `node`.
:::

:::param{name="code" type="string" required="false"}
Script or command to execute inside the container when `codeLanguage !== "none"`.
:::

:::param{name="shutdownAfterCode" type="boolean" required="false" default="false"}
When `true` (and code is configured), immediately stops the container once code execution finishes.
:::

```bash title="Create Cron Job with Code"
curl -X POST http://localhost:3813/api/container/pmprobe1/schedules \
  -H "Authorization: Bearer a2c_pk_..." \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Probe Echo Job",
    "scheduleType": "cron",
    "cronExpression": "30 2 * * *",
    "codeLanguage": "bash",
    "code": "echo scheduled-ok",
    "shutdownAfterCode": false
  }'
```

:::tabs
::tab{label="201 Created"}
```json title="201 Created"
{
  "success": true,
  "schedule": {
    "id": "83af6cc2-ff2a-4a05-ad55-6832c35bf622",
    "containerName": "pmprobe1",
    "name": "Probe Echo Job",
    "enabled": true,
    "scheduleType": "cron",
    "cronExpression": "30 2 * * *",
    "intervalMinutes": null,
    "runAt": null,
    "shutdownAt": null,
    "shutdownAfterMinutes": null,
    "codeLanguage": "bash",
    "code": "echo scheduled-ok",
    "shutdownAfterCode": false,
    "nextRunAt": "2026-12-18T02:30:00.000Z",
    "pendingShutdownAt": null,
    "lastRunAt": null,
    "lastStatus": "idle",
    "lastExitCode": null,
    "lastOutput": null,
    "lastError": null,
    "runCount": 0,
    "createdAt": "2026-12-18T00:20:18.486Z",
    "updatedAt": "2026-12-18T00:20:18.486Z"
  }
}
```
::tab{label="400 Bad Request"}
```json title="400 Bad Request — Validation Error"
{
  "success": false,
  "error": "Schedule name is required (1-100 chars)."
}
```
::tab{label="403 Forbidden"}
```json title="403 Forbidden — Missing pc:lifecycle"
{
  "success": false,
  "error": "Forbidden: \"pm_viewer_tmp\" lacks permission \"pc:lifecycle\" on \"pmprobe1\"."
}
```
:::

## Update, Delete, Trigger & Logs

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `PATCH` | `/api/container/:identifier/schedules/:scheduleId` | `pc:lifecycle` | Edit timing/code/shutdown policy or toggle `{ "enabled": false }` |
| `DELETE` | `/api/container/:identifier/schedules/:scheduleId` | `pc:lifecycle` | Delete schedule and cascade-delete its run logs |
| `POST` | `/api/container/:identifier/schedules/:scheduleId/run` | `pc:lifecycle` | Trigger the schedule immediately (returns `202 Accepted`) |
| `GET` | `/api/container/:identifier/schedules/:scheduleId/runs` | `pc:view` | Fetch up to 50 most recent execution runs with stdout/stderr and exit codes |

:::tabs
::tab{label="200 OK (PATCH)"}
```json title="200 OK — PATCH /schedules/:scheduleId"
{
  "success": true,
  "schedule": {
    "id": "83af6cc2-ff2a-4a05-ad55-6832c35bf622",
    "containerName": "pmprobe1",
    "name": "Probe Echo Job",
    "enabled": false,
    "scheduleType": "cron",
    "cronExpression": "30 2 * * *",
    "intervalMinutes": null,
    "runAt": null,
    "shutdownAt": null,
    "shutdownAfterMinutes": null,
    "codeLanguage": "bash",
    "code": "echo scheduled-ok",
    "shutdownAfterCode": false,
    "nextRunAt": null,
    "pendingShutdownAt": null,
    "lastRunAt": null,
    "lastStatus": "idle",
    "lastExitCode": null,
    "lastOutput": null,
    "lastError": null,
    "runCount": 0,
    "createdAt": "2026-12-18T00:20:18.486Z",
    "updatedAt": "2026-12-18T00:20:18.528Z"
  }
}
```
::tab{label="202 Accepted (manual run)"}
```json title="202 Accepted — POST /schedules/:scheduleId/run"
{
  "success": true,
  "message": "Triggered schedule \"Probe Echo Job\"."
}
```
::tab{label="200 OK (runs log)"}
```json title="200 OK — GET /schedules/:scheduleId/runs"
{
  "success": true,
  "runs": [
    {
      "id": "6c40dc65-0dca-453e-bf5e-6418dde8576e",
      "scheduleId": "83af6cc2-ff2a-4a05-ad55-6832c35bf622",
      "containerName": "pmprobe1",
      "status": "success",
      "triggeredBy": "manual",
      "didStart": false,
      "didShutdown": false,
      "exitCode": 0,
      "output": "scheduled-ok",
      "error": null,
      "startedAt": "2026-12-18T00:20:18.548Z",
      "finishedAt": "2026-12-18T00:20:19.052Z"
    }
  ]
}
```
::tab{label="200 OK (DELETE)"}
```json title="200 OK — DELETE /schedules/:scheduleId"
{
  "success": true,
  "message": "Schedule deleted."
}
```
::tab{label="404 Not Found"}
```json title="404 Not Found"
{
  "success": false,
  "error": "Schedule not found."
}
```
:::

## Validate Cron Expression

:::endpoint{method="POST" path="/api/schedules/validate-cron" auth="Authenticated"}
Validates a 5-field cron expression (`{ "expression": "30 2 * * *" }`) and returns the next 5 upcoming UTC timestamps (or `{ valid: false, error, upcoming: [] }`).
:::

:::tabs
::tab{label="200 OK (Valid)"}
```json title="200 OK — Valid Cron"
{
  "success": true,
  "valid": true,
  "upcoming": [
    "2026-12-18T02:30:00.000Z",
    "2026-12-19T02:30:00.000Z",
    "2026-12-20T02:30:00.000Z",
    "2026-12-21T02:30:00.000Z",
    "2026-12-22T02:30:00.000Z"
  ]
}
```
::tab{label="200 OK (Invalid)"}
```json title="200 OK — Invalid Cron"
{
  "success": true,
  "valid": false,
  "error": "Cron expression must have exactly 5 fields: minute hour day-of-month month day-of-week (e.g. '0 9 * * 1-5').",
  "upcoming": []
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

## WebSocket Event

When schedules are created, updated, triggered, or finish running, the API broadcasts `schedule:updated` with `{ containerName, scheduleId, status }` alongside standard `container:updated` (`running` / `stopped`) lifecycle events.
