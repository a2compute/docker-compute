/**
 * PC Cron & Task Scheduler CLI commands:
 *   a2compute schedule create  --name <pc> --title <label> [--cron | --every | --at] ...
 *   a2compute schedule list    --name <pc>
 *   a2compute schedule run     --name <pc> --id <scheduleId>
 *   a2compute schedule logs    --name <pc> --id <scheduleId>
 *   a2compute schedule enable  --name <pc> --id <scheduleId>
 *   a2compute schedule pause   --name <pc> --id <scheduleId>
 *   a2compute schedule delete  --name <pc> --id <scheduleId>
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printTable, printError, printResult } = require("../lib/display");
const { chalk, withSpinner } = require("../lib/ui");

/**
 * Parses a duration value such as `"30"`, `"30m"`, `"2h"`, or `"1d"` into integer minutes.
 * Exits with an error message if the input is malformed or less than 1.
 *
 * @param {string | number} raw - Raw duration flag value provided by the user.
 * @param {string} flagName - CLI flag name (e.g. `'--every'`) included in validation errors.
 * @returns {number} Duration converted to integer minutes.
 */
function parseMinutesDuration(raw, flagName) {
  const s = String(raw || "").trim().toLowerCase();
  const match = s.match(/^(\d+)(m|min|mins|h|hr|hrs|d|day|days)?$/);
  if (!match) {
    printError(`${flagName} must be an integer or duration like 30m, 2h, 1d (got "${raw}")`);
  }
  const n = Number(match[1]);
  const unit = match[2] || "m";
  if (!Number.isInteger(n) || n < 1) {
    printError(`${flagName} must be >= 1`);
  }
  if (unit.startsWith("d")) return n * 1440;
  if (unit.startsWith("h")) return n * 60;
  return n;
}

/**
 * Parses a date/time string into an ISO-8601 timestamp or exits with an error if invalid.
 *
 * @param {string} raw - Raw datetime string from a CLI flag.
 * @param {string} flagName - CLI flag name (e.g. `'--at'`) included in validation errors.
 * @returns {string} Validated ISO-8601 timestamp string.
 */
function parseIsoOrExit(raw, flagName) {
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) {
    printError(`${flagName} must be a valid date/time (e.g. "2026-12-18T09:00:00")`);
  }
  return d.toISOString();
}

/**
 * Formats an ISO-8601 date string into a compact `YYYY-MM-DD HH:mm` display string.
 *
 * @param {string | null | undefined} iso - ISO-8601 timestamp string.
 * @returns {string} Shortened timestamp string, or `'-'` when empty.
 */
function fmtShortDate(iso) {
  if (!iso) return "-";
  return String(iso).replace("T", " ").slice(0, 16);
}

/**
 * Formats a schedule object's recurrence or one-time timing rule for CLI display.
 *
 * @param {{ scheduleType: string, cronExpression?: string, intervalMinutes?: number }} s - Schedule record from the API.
 * @returns {string} Concise human-readable timing label (e.g. `'cron:0 9 * * 1-5'`, `'every 2h'`, `'once'`).
 */
function fmtTiming(s) {
  if (s.scheduleType === "cron") return `cron:${s.cronExpression}`;
  if (s.scheduleType === "interval") {
    const m = s.intervalMinutes || 0;
    if (m % 1440 === 0) return `every ${m / 1440}d`;
    if (m % 60 === 0) return `every ${m / 60}h`;
    return `every ${m}m`;
  }
  return "once";
}

/**
 * Formats a schedule object's post-run shutdown behavior for CLI display.
 *
 * @param {{ shutdownAfterCode?: boolean, codeLanguage?: string, shutdownAfterMinutes?: number, shutdownAt?: string }} s - Schedule record from the API.
 * @returns {string} Human-readable shutdown policy label (e.g. `'after-code'`, `'after 60m'`, `'stay-on'`).
 */
function fmtShutdown(s) {
  if (s.shutdownAfterCode && s.codeLanguage !== "none") return "after-code";
  if (s.shutdownAfterMinutes) return `after ${s.shutdownAfterMinutes}m`;
  if (s.shutdownAt) return `at ${fmtShortDate(s.shutdownAt)}`;
  return "stay-on";
}

/**
 * Creates a cron, interval, or one-time PC schedule via `POST /api/container/:name/schedules`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`, `--title`, `--cron`, `--every`, `--at`, `--shutdown-at`, `--shutdown-after`, `--lang`, `--code`, `--file`, `--shutdown-after-code`, `--disabled`).
 * @returns {Promise<void>} Resolves once the schedule has been created and summarized.
 * @example
 * ```js
 * await cmdScheduleCreate({ name: "my-pc", title: "Nightly Backup", cron: "0 2 * * *", code: "tar -czf /backup.tgz /data" });
 * ```
 */
async function cmdScheduleCreate(flags) {
  const pcName = getFlag(flags, "name", "n");
  const title = getFlag(flags, "title", "t");
  const cronExpr = getFlag(flags, "cron");
  const every = getFlag(flags, "every");
  const runAt = getFlag(flags, "at");
  const shutdownAt = getFlag(flags, "shutdown-at");
  const shutdownAfter = getFlag(flags, "shutdown-after");
  const langFlag = getFlag(flags, "lang");
  const codeFlag = getFlag(flags, "code");
  const fileFlag = getFlag(flags, "file");
  const shutdownAfterCode = Boolean(getFlag(flags, "shutdown-after-code"));
  const disabled = Boolean(getFlag(flags, "disabled"));

  if (!pcName || pcName === true) printError("--name <pc> is required");
  if (!title || title === true) printError("--title <schedule-name> is required");

  // Determine schedule type
  let scheduleType = "once";
  let cronExpression = null;
  let intervalMinutes = null;

  if (cronExpr && cronExpr !== true) {
    scheduleType = "cron";
    cronExpression = String(cronExpr).trim();
  } else if (every && every !== true) {
    scheduleType = "interval";
    intervalMinutes = parseMinutesDuration(every, "--every");
  } else if (!runAt && !shutdownAt) {
    printError("Specify one of --cron <expr>, --every <duration>, --at <datetime>, or --shutdown-at <datetime>");
  }

  // Resolve optional script code (inline --code or from --file)
  let code = "";
  if (fileFlag && fileFlag !== true) {
    const resolvedPath = path.resolve(String(fileFlag));
    if (!fs.existsSync(resolvedPath)) {
      printError(`Script file not found: ${resolvedPath}`);
    }
    code = fs.readFileSync(resolvedPath, "utf8");
  } else if (codeFlag && codeFlag !== true) {
    code = String(codeFlag);
  }

  let codeLanguage = "none";
  if (langFlag && langFlag !== true) {
    codeLanguage = String(langFlag).toLowerCase();
  } else if (code.trim()) {
    // Infer language from file extension if provided, else default to bash
    const ext = fileFlag && typeof fileFlag === "string" ? path.extname(fileFlag).toLowerCase() : "";
    if (ext === ".py") codeLanguage = "python";
    else if (ext === ".js" || ext === ".mjs") codeLanguage = "node";
    else codeLanguage = "bash";
  }

  const payload = {
    name: String(title).trim(),
    enabled: !disabled,
    scheduleType,
    cronExpression,
    intervalMinutes,
    runAt: runAt && runAt !== true ? parseIsoOrExit(runAt, "--at") : null,
    shutdownAt:
      shutdownAt && shutdownAt !== true
        ? parseIsoOrExit(shutdownAt, "--shutdown-at")
        : null,
    shutdownAfterMinutes:
      shutdownAfter && shutdownAfter !== true
        ? parseMinutesDuration(shutdownAfter, "--shutdown-after")
        : null,
    codeLanguage,
    code: codeLanguage === "none" ? "" : code,
    shutdownAfterCode,
  };

  const data = await withSpinner(
    `Creating schedule "${payload.name}" on "${pcName}"...`,
    () =>
      apiCall(
        "POST",
        `/api/container/${encodeURIComponent(pcName)}/schedules`,
        payload,
      ),
  );
  if (!data.success) printError(data.error || "Failed to create schedule");

  const s = data.schedule;
  console.log(
    chalk.green(`\n  ✓ Schedule "${s.name}" created (id: ${s.id})\n`) +
      chalk.dim(
        `    PC: ${s.containerName}  |  Mode: ${fmtTiming(s)}  |  Next start: ${fmtShortDate(s.nextRunAt)}  |  Shutdown: ${fmtShutdown(s)}\n`,
      ),
  );
}

/**
 * Lists all configured schedules for a container via `GET /api/container/:name/schedules`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`).
 * @returns {Promise<void>} Resolves once the schedules table has been printed.
 * @example
 * ```js
 * await cmdScheduleList({ name: "my-pc" });
 * ```
 */
async function cmdScheduleList(flags) {
  const pcName = getFlag(flags, "name", "n");
  if (!pcName || pcName === true) printError("--name <pc> is required");

  const data = await withSpinner(`Fetching schedules for "${pcName}"...`, () =>
    apiCall("GET", `/api/container/${encodeURIComponent(pcName)}/schedules`),
  );
  if (!data.success) printError(data.error || "Failed to list schedules");

  const list = data.schedules || [];
  if (list.length === 0) {
    console.log(chalk.dim(`\n  No schedules configured for "${pcName}".\n`));
    return;
  }

  const rows = list.map((s) => ({
    id: s.id,
    title: s.name,
    state: s.lastStatus === "running" ? "running" : s.enabled ? "active" : "paused",
    timing: fmtTiming(s),
    code: s.codeLanguage || "none",
    shutdown: fmtShutdown(s),
    next_run: fmtShortDate(s.nextRunAt),
    runs: s.runCount || 0,
  }));

  printTable(rows, ["id", "title", "state", "timing", "code", "shutdown", "next_run", "runs"]);
}

/**
 * Immediately triggers a schedule run via `POST /api/container/:name/schedules/:id/run`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--id`/`-i`).
 * @returns {Promise<void>} Resolves once the manual trigger completes.
 * @example
 * ```js
 * await cmdScheduleRun({ name: "my-pc", id: "sched-uuid-123" });
 * ```
 */
async function cmdScheduleRun(flags) {
  const pcName = getFlag(flags, "name", "n");
  const id = getFlag(flags, "id", "i");
  if (!pcName || pcName === true) printError("--name <pc> is required");
  if (!id || id === true) printError("--id <schedule-id> is required");

  const data = await withSpinner(`Triggering schedule ${id} on "${pcName}"...`, () =>
    apiCall(
      "POST",
      `/api/container/${encodeURIComponent(pcName)}/schedules/${encodeURIComponent(String(id))}/run`,
    ),
  );
  if (!data.success) printError(data.error || "Failed to trigger schedule");
  printResult(data);
}

/**
 * Fetches and prints historical run logs for a schedule via `GET /api/container/:name/schedules/:id/runs`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--id`/`-i`).
 * @returns {Promise<void>} Resolves once the run logs table has been printed.
 * @example
 * ```js
 * await cmdScheduleLogs({ name: "my-pc", id: "sched-uuid-123" });
 * ```
 */
async function cmdScheduleLogs(flags) {
  const pcName = getFlag(flags, "name", "n");
  const id = getFlag(flags, "id", "i");
  if (!pcName || pcName === true) printError("--name <pc> is required");
  if (!id || id === true) printError("--id <schedule-id> is required");

  const data = await withSpinner(`Fetching run logs for schedule ${id}...`, () =>
    apiCall(
      "GET",
      `/api/container/${encodeURIComponent(pcName)}/schedules/${encodeURIComponent(String(id))}/runs`,
    ),
  );
  if (!data.success) printError(data.error || "Failed to fetch schedule logs");

  const runs = data.runs || [];
  if (runs.length === 0) {
    console.log(chalk.dim(`\n  No runs recorded yet for schedule ${id}.\n`));
    return;
  }

  const rows = runs.map((r) => ({
    started: fmtShortDate(r.startedAt),
    status: r.status,
    trigger: r.triggeredBy,
    start: r.didStart ? "yes" : "no",
    shutdown: r.didShutdown ? "yes" : "no",
    exit: r.exitCode !== null && r.exitCode !== undefined ? r.exitCode : "-",
    output: (r.error || r.output || "-").replace(/\s+/g, " ").slice(0, 60),
  }));

  printTable(rows, ["started", "status", "trigger", "start", "shutdown", "exit", "output"]);
}

/**
 * Enables or pauses an existing schedule via `PATCH /api/container/:name/schedules/:id`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--id`/`-i`).
 * @param {boolean} enabled - Target state (`true` to enable, `false` to pause).
 * @returns {Promise<void>} Resolves once the schedule's enabled state is updated.
 * @example
 * ```js
 * await SCHEDULE_COMMANDS.pause({ name: "my-pc", id: "sched-uuid-123" });
 * ```
 */
async function cmdScheduleToggle(flags, enabled) {
  const pcName = getFlag(flags, "name", "n");
  const id = getFlag(flags, "id", "i");
  if (!pcName || pcName === true) printError("--name <pc> is required");
  if (!id || id === true) printError("--id <schedule-id> is required");

  const verb = enabled ? "Enabling" : "Pausing";
  const data = await withSpinner(`${verb} schedule ${id}...`, () =>
    apiCall(
      "PATCH",
      `/api/container/${encodeURIComponent(pcName)}/schedules/${encodeURIComponent(String(id))}`,
      { enabled },
    ),
  );
  if (!data.success) printError(data.error || "Failed to update schedule");
  console.log(
    chalk.green(
      `\n  ✓ Schedule "${data.schedule.name}" is now ${enabled ? "enabled" : "paused"}.\n`,
    ),
  );
}

/**
 * Deletes a schedule by UUID via `DELETE /api/container/:name/schedules/:id`.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`/`-n`, `--id`/`-i`).
 * @returns {Promise<void>} Resolves once the schedule has been deleted.
 * @example
 * ```js
 * await cmdScheduleDelete({ name: "my-pc", id: "sched-uuid-123" });
 * ```
 */
async function cmdScheduleDelete(flags) {
  const pcName = getFlag(flags, "name", "n");
  const id = getFlag(flags, "id", "i");
  if (!pcName || pcName === true) printError("--name <pc> is required");
  if (!id || id === true) printError("--id <schedule-id> is required");

  const data = await withSpinner(`Deleting schedule ${id}...`, () =>
    apiCall(
      "DELETE",
      `/api/container/${encodeURIComponent(pcName)}/schedules/${encodeURIComponent(String(id))}`,
    ),
  );
  if (!data.success) printError(data.error || "Failed to delete schedule");
  printResult(data);
}

const SCHEDULE_COMMANDS = {
  create: cmdScheduleCreate,
  list: cmdScheduleList,
  run: cmdScheduleRun,
  logs: cmdScheduleLogs,
  enable: (flags) => cmdScheduleToggle(flags, true),
  pause: (flags) => cmdScheduleToggle(flags, false),
  delete: cmdScheduleDelete,
};

module.exports = {
  SCHEDULE_COMMANDS,
  cmdScheduleCreate,
  cmdScheduleList,
  cmdScheduleRun,
  cmdScheduleLogs,
  cmdScheduleDelete,
};
