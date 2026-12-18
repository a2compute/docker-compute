---
title: Schedules & Cron Jobs
description: Automate PC startup, code execution, and automatic shutdown on one-time, interval, or cron schedules.
---

A2Compute includes a built-in **PC Cron & Task Scheduler** that wakes up containers on schedule, optionally executes **Bash**, **Python 3**, or **Node.js** code inside them, records stdout/stderr + exit codes, and optionally shuts the container down when finished.

## Scheduling Modes

Every schedule attached to a PC supports three recurrence modes:

| Mode | Use Case | Example |
| --- | --- | --- |
| **One-time** (`once`) | Boot (and/or shut down) a computer at a specific date and time | Start tonight at `23:00`, run backup script, shut down when done |
| **Repeat Interval** (`interval`) | Repeat every `N` minutes, hours, or days | Run a health check every `30m` or `6h` |
| **Cron Expression** (`cron`) | Standard 5-field cron schedule (`min hour dom month dow`) | `0 9 * * 1-5` — boot every weekday at 09:00 |

## Shutdown Policies

Choose what happens after a scheduled PC starts:

- **Stay running** — Leaves the computer running until you stop it manually.
- **Shutdown immediately after code finishes** (`shutdownAfterCode`) — Ideal for batch jobs, nightly scrapes, and CI runs so the PC consumes zero resources once the script exits.
- **Shutdown after duration** (`shutdownAfterMinutes`) — Automatically stops the PC `N` minutes after it boots (works for one-time, interval, and cron schedules).
- **Shutdown at specific date & time** (`shutdownAt`) — Stops the PC at an exact timestamp (one-time schedules, including standalone shutdowns for already-running PCs).

## Quick Example

:::tabs
::tab{label="CLI"}
```bash
# Boot every weekday at 09:00, run a Python report script, then shut down
a2compute schedule create \
  --name analytics-pc \
  --title "Weekday morning report" \
  --cron "0 9 * * 1-5" \
  --lang python \
  --code "import datetime; print('Report generated at', datetime.datetime.now())" \
  --shutdown-after-code

# Test immediately without waiting for the next cron tick
a2compute schedule list --name analytics-pc
a2compute schedule run  --name analytics-pc --id <schedule-id>
a2compute schedule logs --name analytics-pc --id <schedule-id>
```
::tab{label="Dashboard UI"}
1. Open the [Dashboard](/dashboard), click `⋯` on any computer card, and select **Schedules** (or click **Schedules** in the top bar while inside a computer workspace).
2. Click **New Schedule**, pick **One-time**, **Repeat Interval**, or **Cron Expression** (with instant next-run preview).
3. Optionally select **Bash**, **Python 3**, or **Node.js**, paste your script, and choose a **Shutdown Policy**.
4. Use **Run now**, **Logs**, **Pause / Enable**, **Edit**, or **Delete** directly from the schedule card.
::tab{label="REST API"}
```bash
curl -X POST http://localhost:3813/api/container/analytics-pc/schedules \
  -H "Authorization: Bearer a2c_pk_..." \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Weekday morning report",
    "scheduleType": "cron",
    "cronExpression": "0 9 * * 1-5",
    "codeLanguage": "python",
    "code": "print(\"hello from cron\")",
    "shutdownAfterCode": true
  }'
```
:::

## Execution Audit & Run Logs

Every trigger — whether fired automatically by the background scheduler or triggered manually via **Run now** — creates an immutable `PcScheduleRun` entry recording:

- Start and finish timestamps (`startedAt`, `finishedAt`)
- Whether the scheduler started and/or shut down the container (`didStart`, `didShutdown`)
- Code exit code, stdout/stderr output, and any error message
- Full mirror into the computer's **History** activity log (`/computer/:id/history`)

:::tip Permissions
Viewing schedules and run logs requires `pc:view`. Creating, editing, running, or deleting schedules requires `pc:lifecycle`, and scheduling executable code (`bash`, `python`, `node`) additionally requires `pc:exec`.
:::

## Related References

- [CLI Reference: Schedules & Cron](/docs/cli/schedules)
- [API Reference: PC Schedules](/docs/api/schedules)
