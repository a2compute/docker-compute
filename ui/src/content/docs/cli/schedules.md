---
title: Schedules & Cron
description: Create, list, test-run, inspect logs, pause, enable, and delete scheduled PC start/code/shutdown jobs from the CLI.
---

Manage one-time, repeating interval, and 5-field cron schedules for any computer using `a2compute schedule <subcommand>`.

## `a2compute schedule create`

Create a schedule that boots a PC, optionally executes inline code or a local script file, and optionally shuts the PC down.

| Flag | Type | Description |
| --- | --- | --- |
| `--name`, `-n` | `str` | Target container name or ID (**required**) |
| `--title`, `-t` | `str` | Human-readable schedule name (**required**) |
| `--cron` | `str` | Standard 5-field cron expression (`min hour dom month dow`), e.g. `"0 9 * * 1-5"` |
| `--every` | `str` | Repeat interval (`30m`, `2h`, `1d`, or integer minutes) |
| `--at` | `str` | One-time or initial start timestamp (ISO or local datetime) |
| `--shutdown-at` | `str` | One-time shutdown timestamp |
| `--shutdown-after` | `str` | Shut down after duration following start (e.g. `45m`, `2h`) |
| `--lang` | `str` | Code runtime: `none`, `bash`, `python`, or `node` (auto-inferred when `--code` or `--file` is supplied) |
| `--code` | `str` | Inline command or script to execute once the PC boots |
| `--file` | `str` | Path to a local script file (`.sh`, `.py`, `.js`) whose contents will be scheduled |
| `--shutdown-after-code` | `flag` | Stop the PC immediately after the scheduled code completes |
| `--disabled` | `flag` | Create the schedule in a paused state |

### Examples

```bash title="Cron Job: Run Script & Auto-Shutdown"
a2compute schedule create \
  --name worker-1 \
  --title "Nightly DB backup" \
  --cron "0 2 * * *" \
  --file ./scripts/backup.py \
  --shutdown-after-code
```

```bash title="Repeat Interval: Boot Every 6 Hours for 30 Minutes"
a2compute schedule create \
  --name scraper-box \
  --title "6h scraping window" \
  --every 6h \
  --lang bash \
  --code "cd /root/scraper && npm run sync" \
  --shutdown-after 30m
```

```bash title="One-Time Scheduled Start & Shutdown Window"
a2compute schedule create \
  --name demo-desktop \
  --title "Client demo window" \
  --at "2026-12-20T14:00:00" \
  --shutdown-at "2026-12-20T16:00:00"
```

## Listing, Running & Inspecting Logs

```bash title="List, Trigger & Inspect"
# List all schedules on a PC
a2compute schedule list --name worker-1

# Trigger a schedule immediately (manual test run)
a2compute schedule run --name worker-1 --id <schedule-uuid>

# View recent execution history (status, start/shutdown flags, exit code, output)
a2compute schedule logs --name worker-1 --id <schedule-uuid>
```

## Pause, Enable & Delete

```bash title="Manage Schedule State"
a2compute schedule pause  --name worker-1 --id <schedule-uuid>
a2compute schedule enable --name worker-1 --id <schedule-uuid>
a2compute schedule delete --name worker-1 --id <schedule-uuid>
```
