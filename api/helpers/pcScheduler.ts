/**
 * PC Cron & Task Scheduler engine.
 *
 * Features:
 *   - Standard 5-field cron expression parser & fast next-run calculator
 *     (`minute hour dayOfMonth month dayOfWeek`, supporting `*`, `* /n`, `a-b`, `a-b/n`, `a,b`)
 *   - Interval schedules (`every N minutes/hours/days`)
 *   - One-time schedules (`runAt` + optional `shutdownAt` or `shutdownAfterMinutes`)
 *   - Optional code execution after PC boots (`bash`, `python`, `node`)
 *   - Optional automatic shutdown right after code finishes, after N minutes, or at a fixed time
 *   - Full run audit log in `PcScheduleRuns` and live WebSocket updates (`schedule:updated`, `container:updated`)
 */

import { Op } from "sequelize";
import {
  PcSchedule,
  PcScheduleRun,
  type ScheduleCodeLanguage,
  type ScheduleTriggerSource,
} from "../db/models";
import { execFilePromise, resumeContainer, spawnDocker } from "./docker";
import { executeBash, executePython } from "./computerController";
import { logActivity } from "./activityLogger";
import { broadcast } from "../ws/broadcast";

const POLL_INTERVAL_MS = 10_000;
const MAX_OUTPUT_CHARS = 32_000;

interface ParsedCron {
  minutes: Set<number>;
  hours: Set<number>;
  doms: Set<number>;
  months: Set<number>;
  dows: Set<number>;
  domWildcard: boolean;
  dowWildcard: boolean;
}

// --- 5-Field Cron Parser ---

/**
 * Parses a single field of a 5-field cron expression (`*`, steps, ranges, and comma lists)
 * into a set of valid numeric values and a wildcard flag.
 *
 * @param field - Raw cron field token (e.g., `"*\/15"`, `"1-5"`, `"0,30"`).
 * @param min - Minimum allowed numeric value for this field.
 * @param max - Maximum allowed numeric value for this field.
 * @param normalizeDow - When `true`, maps day-of-week `7` (Sunday) to `0`. Defaults to `false`.
 * @returns An object containing the matched `values` set and whether the field was a bare wildcard (`"*"`).
 */
function parseCronField(
  field: string,
  min: number,
  max: number,
  normalizeDow = false,
): { values: Set<number>; wildcard: boolean } {
  const trimmed = field.trim();
  if (!trimmed) {
    throw new Error("Empty cron field");
  }

  const values = new Set<number>();
  const wildcard = trimmed === "*";
  const parts = trimmed.split(",");

  for (const part of parts) {
    const p = part.trim();
    if (!p) throw new Error(`Invalid cron token "${field}"`);

    const [rangePart, stepStr, extra] = p.split("/");
    if (extra !== undefined) {
      throw new Error(`Invalid cron step syntax "${p}"`);
    }

    let step = 1;
    if (stepStr !== undefined) {
      if (!/^\d+$/.test(stepStr)) {
        throw new Error(`Invalid cron step "${stepStr}"`);
      }
      step = Number(stepStr);
      if (!Number.isInteger(step) || step <= 0) {
        throw new Error(`Cron step must be > 0 in "${p}"`);
      }
    }

    let start: number;
    let end: number;

    if (rangePart === "*") {
      start = min;
      end = max;
    } else if (rangePart.includes("-")) {
      const [sStr, eStr, extraDash] = rangePart.split("-");
      if (extraDash !== undefined || !/^\d+$/.test(sStr) || !/^\d+$/.test(eStr)) {
        throw new Error(`Invalid cron range "${rangePart}"`);
      }
      start = Number(sStr);
      end = Number(eStr);
      if (start > end) {
        throw new Error(`Cron range start > end in "${rangePart}"`);
      }
    } else {
      if (!/^\d+$/.test(rangePart)) {
        throw new Error(`Invalid cron value "${rangePart}"`);
      }
      start = Number(rangePart);
      end = stepStr !== undefined ? max : start;
    }

    if (start < min || end > max) {
      throw new Error(`Cron value out of range (${min}-${max}) in "${p}"`);
    }

    for (let v = start; v <= end; v += step) {
      values.add(normalizeDow && v === 7 ? 0 : v);
    }
  }

  if (values.size === 0) {
    throw new Error(`Cron field "${field}" matched no values`);
  }

  return { values, wildcard };
}

/**
 * Parses a standard 5-field cron expression (`minute hour day-of-month month day-of-week`)
 * into sets of matching calendar values. Throws an `Error` if the expression is malformed.
 *
 * @param expr - 5-field cron expression string (e.g., `"0 9 * * 1-5"`).
 * @returns A {@link ParsedCron} structure containing allowed sets for each field and day wildcard flags.
 *
 * @example
 * ```ts
 * const parsed = parseCronExpression("0 9 * * 1-5");
 * ```
 */
export function parseCronExpression(expr: string): ParsedCron {
  const parts = String(expr || "").trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new Error(
      "Cron expression must have exactly 5 fields: minute hour day-of-month month day-of-week (e.g. '0 9 * * 1-5').",
    );
  }

  const minute = parseCronField(parts[0], 0, 59);
  const hour = parseCronField(parts[1], 0, 23);
  const dom = parseCronField(parts[2], 1, 31);
  const month = parseCronField(parts[3], 1, 12);
  const dow = parseCronField(parts[4], 0, 7, true);

  return {
    minutes: minute.values,
    hours: hour.values,
    doms: dom.values,
    months: month.values,
    dows: dow.values,
    domWildcard: dom.wildcard,
    dowWildcard: dow.wildcard,
  };
}

/**
 * Validates a 5-field cron expression and confirms it matches at least one future date.
 *
 * @param expr - Cron expression string to validate.
 * @returns `{ valid: true }` when valid, or `{ valid: false, error }` describing the syntax or matching error.
 *
 * @example
 * ```ts
 * const check = validateCronExpression("0 9 * * 1-5");
 * ```
 */
export function validateCronExpression(expr: string): { valid: boolean; error?: string } {
  try {
    const next = getNextCronDate(expr, new Date());
    if (!next) {
      return { valid: false, error: "Cron expression never matches any future date." };
    }
    return { valid: true };
  } catch (err) {
    return { valid: false, error: (err as Error).message };
  }
}

/**
 * Computes the next matching `Date` strictly after `afterDate` using fast month/day/hour jumping
 * (scanning up to 4 years ahead to accommodate leap day Feb 29).
 *
 * @param expr - Standard 5-field cron expression string.
 * @param afterDate - Reference timestamp; the returned date is strictly later than this instant. Defaults to `new Date()`.
 * @returns The next matching `Date`, or `null` if no date matches within 4 years.
 *
 * @example
 * ```ts
 * const nextRun = getNextCronDate("0 8 * * *", new Date());
 * ```
 */
export function getNextCronDate(expr: string, afterDate: Date = new Date()): Date | null {
  const cron = parseCronExpression(expr);

  const cursor = new Date(afterDate.getTime());
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);

  const maxYear = cursor.getFullYear() + 4;

  while (cursor.getFullYear() <= maxYear) {
    const month = cursor.getMonth() + 1; // 1..12
    if (!cron.months.has(month)) {
      cursor.setMonth(cursor.getMonth() + 1, 1);
      cursor.setHours(0, 0, 0, 0);
      continue;
    }

    const dom = cursor.getDate(); // 1..31
    const dow = cursor.getDay(); // 0..6
    const domMatch = cron.doms.has(dom);
    const dowMatch = cron.dows.has(dow);
    const dayMatches =
      cron.domWildcard && cron.dowWildcard
        ? true
        : cron.domWildcard
          ? dowMatch
          : cron.dowWildcard
            ? domMatch
            : domMatch || dowMatch;

    if (!dayMatches) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(0, 0, 0, 0);
      continue;
    }

    const hour = cursor.getHours();
    if (!cron.hours.has(hour)) {
      cursor.setHours(hour + 1, 0, 0, 0);
      continue;
    }

    const minute = cursor.getMinutes();
    if (!cron.minutes.has(minute)) {
      cursor.setMinutes(minute + 1, 0, 0);
      continue;
    }

    return new Date(cursor.getTime());
  }

  return null;
}

/**
 * Computes the next `count` upcoming run timestamps (clamped to `1..20`) for a 5-field cron expression.
 *
 * @param expr - Standard 5-field cron expression string.
 * @param count - Number of future trigger dates to compute (clamped to `1..20`). Defaults to `5`.
 * @param fromDate - Starting reference timestamp. Defaults to `new Date()`.
 * @returns Ordered array of upcoming matching `Date` instances.
 *
 * @example
 * ```ts
 * const preview = getUpcomingCronDates("0 9 * * 1-5", 3);
 * ```
 */
export function getUpcomingCronDates(
  expr: string,
  count = 5,
  fromDate: Date = new Date(),
): Date[] {
  const results: Date[] = [];
  let cursor = fromDate;
  const safeCount = Math.max(1, Math.min(20, count));
  for (let i = 0; i < safeCount; i++) {
    const next = getNextCronDate(expr, cursor);
    if (!next) break;
    results.push(next);
    cursor = next;
  }
  return results;
}

// --- Schedule Next-Run Calculation ---

/**
 * Computes the next scheduled execution timestamp for a `"once"`, `"interval"`, or `"cron"` schedule.
 *
 * @param spec - Schedule timing configuration (`enabled`, `scheduleType`, `cronExpression`, `intervalMinutes`, `runAt`).
 * @param fromDate - Reference timestamp used to calculate the next trigger. Defaults to `new Date()`.
 * @param isInitial - When `true`, allows up to 60 seconds of past clock skew on `runAt` so immediate saves still fire. Defaults to `false`.
 * @returns The computed next run `Date`, or `null` if disabled or no future run exists.
 *
 * @example
 * ```ts
 * const nextAt = computeNextRunAt({ enabled: true, scheduleType: "interval", intervalMinutes: 30 });
 * ```
 */
export function computeNextRunAt(
  spec: {
    enabled: boolean;
    scheduleType: "once" | "interval" | "cron";
    cronExpression?: string | null;
    intervalMinutes?: number | null;
    runAt?: Date | null;
  },
  fromDate: Date = new Date(),
  isInitial = false,
): Date | null {
  if (!spec.enabled) return null;

  if (spec.scheduleType === "once") {
    if (!spec.runAt) return null;
    const t = spec.runAt.getTime();
    if (!Number.isFinite(t)) return null;
    // On initial save, allow slight clock skew (up to 60s ago) so "now" still fires
    if (isInitial && t >= fromDate.getTime() - 60_000) {
      return new Date(t);
    }
    return t > fromDate.getTime() ? new Date(t) : null;
  }

  if (spec.scheduleType === "interval") {
    const mins = Number(spec.intervalMinutes ?? 0);
    if (!Number.isFinite(mins) || mins < 1) return null;
    if (isInitial && spec.runAt && spec.runAt.getTime() >= fromDate.getTime() - 60_000) {
      return new Date(spec.runAt.getTime());
    }
    return new Date(fromDate.getTime() + mins * 60_000);
  }

  if (spec.scheduleType === "cron") {
    if (!spec.cronExpression) return null;
    return getNextCronDate(spec.cronExpression, fromDate);
  }

  return null;
}

// --- Container Helpers ---

/**
 * Returns a promise that resolves after `ms` milliseconds.
 *
 * @param ms - Delay duration in milliseconds.
 * @returns A promise that resolves once the timeout elapses.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Checks whether a Docker container is currently in the running state via `docker inspect`.
 *
 * @param containerName - Canonical container name to inspect.
 * @returns A promise resolving to `true` if `State.Running` is `"true"`, otherwise `false`.
 */
async function isContainerRunning(containerName: string): Promise<boolean> {
  try {
    const out = await execFilePromise("docker", [
      "inspect",
      "-f",
      "{{.State.Running}}",
      containerName,
    ]);
    return out.trim() === "true";
  } catch {
    return false;
  }
}

/**
 * Polls a container every 500 ms until it reports running or the timeout expires.
 *
 * @param containerName - Canonical container name to poll.
 * @param timeoutMs - Maximum wait duration in milliseconds. Defaults to `15_000`.
 * @returns A promise resolving to `true` if the container reached running state in time, otherwise `false`.
 */
async function waitForContainerRunning(
  containerName: string,
  timeoutMs = 15_000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isContainerRunning(containerName)) return true;
    await sleep(500);
  }
  return false;
}

/**
 * Stops a container only if it is currently running and broadcasts `container:updated`.
 *
 * @param containerName - Canonical container name to stop.
 * @returns A promise resolving to `true` if the container was stopped, or `false` if it was already stopped.
 */
async function stopContainerSafe(containerName: string): Promise<boolean> {
  const running = await isContainerRunning(containerName);
  if (!running) return false;
  await execFilePromise("docker", ["stop", containerName]);
  broadcast("container:updated", { name: containerName, status: "stopped" });
  return true;
}

/**
 * Executes a scheduled script inside a running container using the configured language runtime
 * (`bash`, `python`, or `node`).
 *
 * @param containerName - Canonical name of the running target container.
 * @param language - Configured script runtime (`"none"`, `"bash"`, `"python"`, or `"node"`).
 * @param code - Script source or shell command text to execute.
 * @returns A promise resolving to `{ output, exitCode }`.
 */
async function runScheduledCode(
  containerName: string,
  language: ScheduleCodeLanguage,
  code: string,
): Promise<{ output: string; exitCode: number }> {
  if (language === "bash") {
    const result = (await executeBash(containerName, { command: code })) as {
      output?: string;
      exitCode?: number;
    };
    return {
      output: String(result.output ?? ""),
      exitCode: Number(result.exitCode ?? 0),
    };
  }

  if (language === "python") {
    const result = (await executePython(containerName, { code })) as {
      output?: string;
      exitCode?: number;
    };
    return {
      output: String(result.output ?? ""),
      exitCode: Number(result.exitCode ?? 0),
    };
  }

  if (language === "node") {
    const res = await spawnDocker(["exec", "-i", containerName, "node"], code);
    const combined = [res.stdout, res.stderr].filter(Boolean).join("\n");
    return {
      output: combined,
      exitCode: res.exitCode,
    };
  }

  return { output: "", exitCode: 0 };
}

/**
 * Truncates captured script output to {@link MAX_OUTPUT_CHARS} characters with a trailing notice.
 *
 * @param text - Raw combined stdout/stderr text.
 * @returns Either the original `text` or a truncated string annotated with the omitted character count.
 */
function truncateOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n… [truncated ${text.length - MAX_OUTPUT_CHARS} chars]`;
}

// --- Schedule Execution Pipeline ---

const activeExecutions = new Set<string>();

/**
 * Executes a single {@link PcSchedule} end-to-end: ensures the container is running, optionally
 * executes its configured script, applies its shutdown policy, records a {@link PcScheduleRun},
 * and broadcasts `schedule:updated` events. Prevents overlapping runs of the same schedule.
 *
 * @param scheduleId - UUID primary key of the {@link PcSchedule} to execute.
 * @param triggeredBy - Execution origin (`"scheduler"` or `"manual"`). Defaults to `"scheduler"`.
 * @returns A promise resolving to the persisted {@link PcScheduleRun} record, or `null` if missing or already running.
 *
 * @example
 * ```ts
 * const run = await executeSchedule(schedule.id, "manual");
 * ```
 */
export async function executeSchedule(
  scheduleId: string,
  triggeredBy: ScheduleTriggerSource = "scheduler",
): Promise<PcScheduleRun | null> {
  if (activeExecutions.has(scheduleId)) {
    return null;
  }

  const schedule = await PcSchedule.findByPk(scheduleId);
  if (!schedule) return null;

  activeExecutions.add(scheduleId);
  const startedAt = new Date();
  const containerName = schedule.containerName;

  const run = await PcScheduleRun.create({
    scheduleId: schedule.id,
    uid: schedule.uid,
    containerName,
    status: "running",
    triggeredBy,
    didStart: false,
    didShutdown: false,
    startedAt,
  });

  await schedule.update({
    lastStatus: "running",
    lastRunAt: startedAt,
    lastError: null,
  });
  broadcast("schedule:updated", {
    containerName,
    scheduleId: schedule.id,
    status: "running",
  });

  let didStart = false;
  let didShutdown = false;
  let exitCode: number | null = null;
  let output: string | null = null;
  let errorMsg: string | null = null;
  let nextPendingShutdownAt: Date | null = schedule.pendingShutdownAt;

  try {
    // 1. Start / unpause container
    const alreadyRunning = await isContainerRunning(containerName);
    if (!alreadyRunning) {
      await resumeContainer(containerName);
      didStart = true;
      broadcast("container:updated", { name: containerName, status: "running" });
      logActivity(containerName, {
        activityType: "schedule_start",
        agent: `scheduler:${schedule.name}`,
        command: `Scheduled start (${schedule.scheduleType})`,
        output: "Container started",
        exitCode: 0,
      });
    }

    const ready = await waitForContainerRunning(containerName, 15_000);
    if (!ready) {
      throw new Error(`Container "${containerName}" did not reach running state within 15s.`);
    }

    // 2. Optionally execute code
    const hasCode =
      schedule.codeLanguage !== "none" && Boolean(schedule.code && schedule.code.trim());
    if (hasCode) {
      // Brief pause after fresh boot so container init finishes
      if (didStart) await sleep(1500);
      const execResult = await runScheduledCode(
        containerName,
        schedule.codeLanguage,
        schedule.code ?? "",
      );
      exitCode = execResult.exitCode;
      output = truncateOutput(execResult.output);

      const actType =
        schedule.codeLanguage === "python"
          ? "python"
          : schedule.codeLanguage === "node"
            ? "exec"
            : "bash";
      logActivity(containerName, {
        activityType: actType,
        agent: `scheduler:${schedule.name}`,
        command: schedule.code ?? "",
        output: output ?? "",
        exitCode,
      });

      if (exitCode !== 0) {
        errorMsg = `Code exited with status ${exitCode}`;
      }
    }

    // 3. Shutdown policy
    if (schedule.shutdownAfterCode && hasCode) {
      didShutdown = await stopContainerSafe(containerName);
      nextPendingShutdownAt = null;
      if (didShutdown) {
        logActivity(containerName, {
          activityType: "schedule_shutdown",
          agent: `scheduler:${schedule.name}`,
          command: "Shutdown after scheduled code execution",
          output: "Container stopped",
          exitCode: 0,
        });
      }
    } else if (schedule.shutdownAfterMinutes && schedule.shutdownAfterMinutes > 0) {
      nextPendingShutdownAt = new Date(
        Date.now() + schedule.shutdownAfterMinutes * 60_000,
      );
    } else if (
      schedule.scheduleType === "once" &&
      schedule.shutdownAt &&
      schedule.shutdownAt.getTime() > Date.now()
    ) {
      nextPendingShutdownAt = schedule.shutdownAt;
    }

    const finalStatus = errorMsg ? "error" : "success";
    const finishedAt = new Date();

    await run.update({
      status: finalStatus,
      didStart,
      didShutdown,
      exitCode,
      output,
      error: errorMsg,
      finishedAt,
    });

    const fresh = await PcSchedule.findByPk(schedule.id);
    if (fresh) {
      const shouldAutoDisable =
        fresh.scheduleType === "once" &&
        triggeredBy === "scheduler" &&
        !nextPendingShutdownAt;

      await fresh.update({
        lastStatus: finalStatus,
        lastExitCode: exitCode,
        lastOutput: output,
        lastError: errorMsg,
        pendingShutdownAt: nextPendingShutdownAt,
        runCount: (fresh.runCount ?? 0) + 1,
        enabled: shouldAutoDisable ? false : fresh.enabled,
      });
    }

    console.log(
      `[pc-scheduler] Schedule "${schedule.name}" on "${containerName}" finished (${finalStatus}, start=${didStart}, shutdown=${didShutdown})`,
    );
  } catch (err) {
    errorMsg = (err as Error).message || "Scheduled execution failed";
    const finishedAt = new Date();

    await run.update({
      status: "error",
      didStart,
      didShutdown,
      exitCode,
      output,
      error: errorMsg,
      finishedAt,
    });

    const fresh = await PcSchedule.findByPk(schedule.id);
    if (fresh) {
      const shouldAutoDisable =
        fresh.scheduleType === "once" &&
        triggeredBy === "scheduler" &&
        !fresh.pendingShutdownAt;
      await fresh.update({
        lastStatus: "error",
        lastExitCode: exitCode,
        lastOutput: output,
        lastError: errorMsg,
        runCount: (fresh.runCount ?? 0) + 1,
        enabled: shouldAutoDisable ? false : fresh.enabled,
      });
    }

    console.warn(
      `[pc-scheduler] Schedule "${schedule.name}" on "${containerName}" failed: ${errorMsg}`,
    );
  } finally {
    activeExecutions.delete(scheduleId);
    broadcast("schedule:updated", {
      containerName,
      scheduleId: schedule.id,
      status: errorMsg ? "error" : "success",
    });
  }

  return run;
}

// --- Periodic Background Sweep ---

let schedulerTimer: NodeJS.Timeout | null = null;
let sweeping = false;

/**
 * Performs a single background scheduler tick: dispatches all due {@link PcSchedule} start/script
 * runs after advancing `nextRunAt`, then executes any due `pendingShutdownAt` container stops.
 * Guarded against re-entrancy so slow ticks never overlap.
 *
 * @returns A promise that resolves once all due schedules and shutdowns for this tick are dispatched.
 */
async function runSchedulerTick(): Promise<void> {
  if (sweeping) return;
  sweeping = true;

  try {
    const now = new Date();

    // 1. Trigger due scheduled starts / code jobs
    const dueStarts = await PcSchedule.findAll({
      where: {
        enabled: true,
        nextRunAt: { [Op.lte]: now },
      },
      order: [["nextRunAt", "ASC"]],
    });

    for (const sched of dueStarts) {
      if (activeExecutions.has(sched.id)) continue;

      // Advance nextRunAt immediately so slow jobs never double-trigger on the next tick
      const following =
        sched.scheduleType === "once"
          ? null
          : computeNextRunAt(
              {
                enabled: sched.enabled,
                scheduleType: sched.scheduleType,
                cronExpression: sched.cronExpression,
                intervalMinutes: sched.intervalMinutes,
                runAt: sched.runAt,
              },
              now,
              false,
            );

      await sched.update({ nextRunAt: following });
      void executeSchedule(sched.id, "scheduler");
    }

    // 2. Trigger due scheduled shutdowns
    const dueShutdowns = await PcSchedule.findAll({
      where: {
        pendingShutdownAt: { [Op.lte]: now },
      },
      order: [["pendingShutdownAt", "ASC"]],
    });

    for (const sched of dueShutdowns) {
      const containerName = sched.containerName;
      const shouldDisableAfter = sched.scheduleType === "once" && !sched.nextRunAt;

      // Clear pendingShutdownAt before stopping to avoid retry storms
      await sched.update({
        pendingShutdownAt: null,
        enabled: shouldDisableAfter ? false : sched.enabled,
      });

      try {
        const stopped = await stopContainerSafe(containerName);
        if (stopped) {
          logActivity(containerName, {
            activityType: "schedule_shutdown",
            agent: `scheduler:${sched.name}`,
            command: "Scheduled PC shutdown",
            output: "Container stopped",
            exitCode: 0,
          });
          console.log(
            `[pc-scheduler] Scheduled shutdown stopped "${containerName}" (schedule "${sched.name}")`,
          );
        }
      } catch (err) {
        console.warn(
          `[pc-scheduler] Scheduled shutdown failed for "${containerName}": ${(err as Error).message}`,
        );
      } finally {
        broadcast("schedule:updated", {
          containerName,
          scheduleId: sched.id,
          status: sched.lastStatus,
        });
      }
    }
  } catch (err) {
    console.warn(`[pc-scheduler] Tick error: ${(err as Error).message}`);
  } finally {
    sweeping = false;
  }
}

/**
 * Starts the background PC cron and task scheduler loop (initial tick after 5 seconds, then
 * polling every 10 seconds). Safe to invoke once during API startup; subsequent calls are no-ops.
 *
 * @returns Nothing.
 *
 * @example
 * ```ts
 * startPcScheduler();
 * ```
 */
export function startPcScheduler(): void {
  if (schedulerTimer) return;

  // Initial check 5s after boot, then every 10 seconds
  setTimeout(() => {
    void runSchedulerTick();
  }, 5_000).unref();

  schedulerTimer = setInterval(() => {
    void runSchedulerTick();
  }, POLL_INTERVAL_MS);
  schedulerTimer.unref();

  console.log("[pc-scheduler] PC cron & task scheduler started (10s poll)");
}
