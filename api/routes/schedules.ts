/**
 * PC Cron & Task Scheduler routes.
 *
 * Routes:
 *   POST   /api/schedules/validate-cron
 *   GET    /api/container/:identifier/schedules
 *   POST   /api/container/:identifier/schedules
 *   PATCH  /api/container/:identifier/schedules/:scheduleId
 *   DELETE /api/container/:identifier/schedules/:scheduleId
 *   POST   /api/container/:identifier/schedules/:scheduleId/run
 *   GET    /api/container/:identifier/schedules/:scheduleId/runs
 */

import { Router, Request, Response } from "express";
import { validateIdentifier } from "../config";
import { authenticate, requirePermission } from "../middleware/auth";
import { principalHasPermission } from "../helpers/iamService";
import {
  Container,
  PcSchedule,
  PcScheduleRun,
  type ScheduleCodeLanguage,
  type ScheduleType,
} from "../db/models";
import {
  computeNextRunAt,
  executeSchedule,
  getUpcomingCronDates,
  validateCronExpression,
} from "../helpers/pcScheduler";
import { broadcast } from "../ws/broadcast";

const router = Router();

const VALID_TYPES = new Set<ScheduleType>(["once", "interval", "cron"]);
const VALID_LANGS = new Set<ScheduleCodeLanguage>(["none", "bash", "python", "node"]);

/**
 * Parses an optional date input value into a `Date` instance or `null` when empty.
 *
 * @param val - Raw date string, timestamp, or empty value from a request payload.
 * @returns A valid `Date` object, or `null` if `val` is `undefined`, `null`, or `""`.
 * @throws {Error} When `val` is non-empty but cannot be parsed into a valid date.
 * @example
 * ```ts
 * const runAt = parseOptionalDate("2026-06-01T09:00:00Z");
 * const none = parseOptionalDate(""); // null
 * ```
 */
function parseOptionalDate(val: unknown): Date | null {
  if (val === undefined || val === null || val === "") return null;
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid date value: "${String(val)}"`);
  }
  return d;
}

/**
 * Serializes a `PcSchedule` Sequelize model into its public JSON response representation
 * with ISO-8601 timestamps and normalized defaults.
 *
 * @param s - `PcSchedule` database row to serialize.
 * @returns Plain JSON-ready object representing the schedule configuration and last run state.
 */
function serializeSchedule(s: PcSchedule) {
  return {
    id: s.id,
    containerName: s.containerName,
    name: s.name,
    enabled: Boolean(s.enabled),
    scheduleType: s.scheduleType,
    cronExpression: s.cronExpression ?? null,
    intervalMinutes: s.intervalMinutes ?? null,
    runAt: s.runAt ? s.runAt.toISOString() : null,
    shutdownAt: s.shutdownAt ? s.shutdownAt.toISOString() : null,
    shutdownAfterMinutes: s.shutdownAfterMinutes ?? null,
    codeLanguage: s.codeLanguage || "none",
    code: s.code ?? "",
    shutdownAfterCode: Boolean(s.shutdownAfterCode),
    nextRunAt: s.nextRunAt ? s.nextRunAt.toISOString() : null,
    pendingShutdownAt: s.pendingShutdownAt ? s.pendingShutdownAt.toISOString() : null,
    lastRunAt: s.lastRunAt ? s.lastRunAt.toISOString() : null,
    lastStatus: s.lastStatus || "idle",
    lastExitCode: s.lastExitCode ?? null,
    lastOutput: s.lastOutput ?? null,
    lastError: s.lastError ?? null,
    runCount: s.runCount ?? 0,
    createdAt: s.createdAt ? s.createdAt.toISOString() : null,
    updatedAt: s.updatedAt ? s.updatedAt.toISOString() : null,
  };
}

/**
 * Serializes a `PcScheduleRun` Sequelize model into its public JSON response representation
 * with ISO-8601 timestamps.
 *
 * @param r - `PcScheduleRun` database row to serialize.
 * @returns Plain JSON-ready object representing a single schedule execution record.
 */
function serializeRun(r: PcScheduleRun) {
  return {
    id: r.id,
    scheduleId: r.scheduleId,
    containerName: r.containerName,
    status: r.status,
    triggeredBy: r.triggeredBy,
    didStart: Boolean(r.didStart),
    didShutdown: Boolean(r.didShutdown),
    exitCode: r.exitCode ?? null,
    output: r.output ?? null,
    error: r.error ?? null,
    startedAt: r.startedAt ? r.startedAt.toISOString() : null,
    finishedAt: r.finishedAt ? r.finishedAt.toISOString() : null,
  };
}

/**
 * `POST /api/schedules/validate-cron`
 *
 * Validates a standard 5-field cron expression and computes the next 5 upcoming
 * execution timestamps in ISO-8601 format.
 *
 * Auth: `authenticate`.
 * Body: `{ expression?: string }`.
 * Response: `200 { success: true, valid: true, upcoming: string[] }` or
 * `200 { success: true, valid: false, error: string, upcoming: [] }`.
 */
router.post("/schedules/validate-cron", authenticate, (req: Request, res: Response): void => {
  const expr = String((req.body as { expression?: string } | undefined)?.expression ?? "").trim();
  const check = validateCronExpression(expr);
  if (!check.valid) {
    res.json({ success: true, valid: false, error: check.error, upcoming: [] });
    return;
  }
  const upcoming = getUpcomingCronDates(expr, 5).map((d) => d.toISOString());
  res.json({ success: true, valid: true, upcoming });
});

/**
 * `GET /api/container/:identifier/schedules`
 *
 * Lists all configured schedules for the target container ordered newest first.
 *
 * Auth: `authenticate`, `requirePermission("pc:view")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, schedules: ReturnType<typeof serializeSchedule>[] }`
 * or `500 { success: false, error: string }`.
 */
router.get(
  "/container/:identifier/schedules",
  authenticate,
  requirePermission("pc:view"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      const schedules = await PcSchedule.findAll({
        where: { containerName: identifier },
        order: [["createdAt", "DESC"]],
      });
      res.json({
        success: true,
        schedules: schedules.map(serializeSchedule),
      });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `POST /api/container/:identifier/schedules`
 *
 * Creates a new one-time (`once`), fixed-interval (`interval`), or 5-field cron (`cron`)
 * schedule for a container, optionally running a script (`bash`, `python`, or `node`)
 * and/or scheduling automatic shutdown. Broadcasts `schedule:updated` on creation.
 *
 * Auth: `authenticate`, `requirePermission("pc:lifecycle")` (plus `"pc:exec"` when `codeLanguage !== "none"`).
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ name: string, scheduleType?: "once" | "interval" | "cron", enabled?: boolean, cronExpression?: string, intervalMinutes?: number, runAt?: string, shutdownAt?: string, shutdownAfterMinutes?: number | null, codeLanguage?: "none" | "bash" | "python" | "node", code?: string, shutdownAfterCode?: boolean }`.
 * Response: `201 { success: true, schedule: ReturnType<typeof serializeSchedule> }`,
 * `400 { success: false, error: string }`, or `403 { success: false, error: string }`.
 */
router.post(
  "/container/:identifier/schedules",
  authenticate,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = String(body.name ?? "").trim();
      if (!name || name.length > 100) {
        res.status(400).json({ success: false, error: "Schedule name is required (1-100 chars)." });
        return;
      }

      const scheduleType = String(body.scheduleType ?? "once") as ScheduleType;
      if (!VALID_TYPES.has(scheduleType)) {
        res.status(400).json({
          success: false,
          error: "scheduleType must be 'once', 'interval', or 'cron'.",
        });
        return;
      }

      const enabled = body.enabled !== false;
      const cronExpression =
        scheduleType === "cron" ? String(body.cronExpression ?? "").trim() : null;
      const intervalMinutes =
        scheduleType === "interval" ? Number(body.intervalMinutes ?? 0) : null;
      const runAt = parseOptionalDate(body.runAt);
      const shutdownAt = scheduleType === "once" ? parseOptionalDate(body.shutdownAt) : null;
      const rawShutMins = body.shutdownAfterMinutes;
      const shutdownAfterMinutes =
        rawShutMins !== undefined && rawShutMins !== null && rawShutMins !== ""
          ? Number(rawShutMins)
          : null;

      const codeLanguage = String(body.codeLanguage ?? "none") as ScheduleCodeLanguage;
      if (!VALID_LANGS.has(codeLanguage)) {
        res.status(400).json({
          success: false,
          error: "codeLanguage must be 'none', 'bash', 'python', or 'node'.",
        });
        return;
      }
      const code = codeLanguage === "none" ? null : String(body.code ?? "");
      if (codeLanguage !== "none" && (!code || !code.trim())) {
        res.status(400).json({
          success: false,
          error: "Code content is required when a code runtime is selected.",
        });
        return;
      }
      if (codeLanguage !== "none" && req.principal) {
        const execPerm = await principalHasPermission(req.principal, identifier, "pc:exec");
        if (!execPerm.allowed) {
          res.status(403).json({
            success: false,
            error: "Forbidden: pc:exec permission is required to schedule code execution.",
          });
          return;
        }
      }
      const shutdownAfterCode = codeLanguage !== "none" && Boolean(body.shutdownAfterCode);

      // Validate timing per mode
      if (scheduleType === "cron") {
        const check = validateCronExpression(cronExpression ?? "");
        if (!check.valid) {
          res.status(400).json({ success: false, error: check.error || "Invalid cron expression." });
          return;
        }
      } else if (scheduleType === "interval") {
        if (!intervalMinutes || !Number.isInteger(intervalMinutes) || intervalMinutes < 1) {
          res.status(400).json({
            success: false,
            error: "intervalMinutes must be an integer >= 1.",
          });
          return;
        }
      } else if (scheduleType === "once") {
        if (!runAt && !shutdownAt) {
          res.status(400).json({
            success: false,
            error: "One-time schedules require a start time (runAt) or a shutdown time (shutdownAt).",
          });
          return;
        }
        if (runAt && shutdownAt && shutdownAt.getTime() <= runAt.getTime()) {
          res.status(400).json({
            success: false,
            error: "Shutdown time must be later than start time.",
          });
          return;
        }
      }

      if (
        shutdownAfterMinutes !== null &&
        (!Number.isInteger(shutdownAfterMinutes) || shutdownAfterMinutes < 1)
      ) {
        res.status(400).json({
          success: false,
          error: "shutdownAfterMinutes must be an integer >= 1.",
        });
        return;
      }

      const now = new Date();
      const nextRunAt = computeNextRunAt(
        { enabled, scheduleType, cronExpression, intervalMinutes, runAt },
        now,
        true,
      );

      // Support standalone one-time scheduled shutdown when only shutdownAt is specified
      const pendingShutdownAt =
        enabled && scheduleType === "once" && !runAt && shutdownAt && shutdownAt.getTime() > now.getTime()
          ? shutdownAt
          : null;

      if (enabled && !nextRunAt && !pendingShutdownAt) {
        res.status(400).json({
          success: false,
          error: "Scheduled time must be in the future.",
        });
        return;
      }

      const containerRow = await Container.findOne({ where: { name: identifier } }).catch(
        () => null,
      );

      const created = await PcSchedule.create({
        uid: containerRow?.uid ?? req.principal?.uid ?? null,
        containerName: identifier,
        name,
        enabled,
        scheduleType,
        cronExpression,
        intervalMinutes,
        runAt,
        shutdownAt,
        shutdownAfterMinutes: shutdownAfterCode ? null : shutdownAfterMinutes,
        codeLanguage,
        code,
        shutdownAfterCode,
        nextRunAt,
        pendingShutdownAt,
      });

      broadcast("schedule:updated", {
        containerName: identifier,
        scheduleId: created.id,
        status: created.lastStatus,
      });

      res.status(201).json({
        success: true,
        schedule: serializeSchedule(created),
      });
    } catch (err) {
      res.status(400).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `PATCH /api/container/:identifier/schedules/:scheduleId`
 *
 * Partially updates an existing container schedule, recalculates its `nextRunAt`
 * and `pendingShutdownAt` timestamps, and broadcasts `schedule:updated`.
 *
 * Auth: `authenticate`, `requirePermission("pc:lifecycle")` (plus `"pc:exec"` when `codeLanguage !== "none"`).
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `scheduleId` — schedule UUID.
 * Body: any mutable subset of `{ name, enabled, scheduleType, cronExpression, intervalMinutes, runAt, shutdownAt, shutdownAfterMinutes, codeLanguage, code, shutdownAfterCode }`.
 * Response: `200 { success: true, schedule: ReturnType<typeof serializeSchedule> }`,
 * `400 { success: false, error: string }`, `403 { success: false, error: string }`,
 * or `404 { success: false, error: string }`.
 */
router.patch(
  "/container/:identifier/schedules/:scheduleId",
  authenticate,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const scheduleId = String(req.params["scheduleId"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      const sched = await PcSchedule.findOne({
        where: { id: scheduleId, containerName: identifier },
      });
      if (!sched) {
        res.status(404).json({ success: false, error: "Schedule not found." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;

      const name =
        body.name !== undefined ? String(body.name).trim() : sched.name;
      if (!name || name.length > 100) {
        res.status(400).json({ success: false, error: "Schedule name must be 1-100 chars." });
        return;
      }

      const enabled =
        body.enabled !== undefined ? Boolean(body.enabled) : Boolean(sched.enabled);
      const scheduleType = (
        body.scheduleType !== undefined ? String(body.scheduleType) : sched.scheduleType
      ) as ScheduleType;
      if (!VALID_TYPES.has(scheduleType)) {
        res.status(400).json({
          success: false,
          error: "scheduleType must be 'once', 'interval', or 'cron'.",
        });
        return;
      }

      const cronExpression =
        scheduleType === "cron"
          ? String(body.cronExpression ?? sched.cronExpression ?? "").trim()
          : null;
      const intervalMinutes =
        scheduleType === "interval"
          ? Number(body.intervalMinutes ?? sched.intervalMinutes ?? 0)
          : null;
      const runAt =
        body.runAt !== undefined ? parseOptionalDate(body.runAt) : sched.runAt;
      const shutdownAt =
        scheduleType === "once"
          ? body.shutdownAt !== undefined
            ? parseOptionalDate(body.shutdownAt)
            : sched.shutdownAt
          : null;
      const shutdownAfterMinutes =
        body.shutdownAfterMinutes !== undefined
          ? body.shutdownAfterMinutes === null || body.shutdownAfterMinutes === ""
            ? null
            : Number(body.shutdownAfterMinutes)
          : sched.shutdownAfterMinutes;

      const codeLanguage = (
        body.codeLanguage !== undefined ? String(body.codeLanguage) : sched.codeLanguage
      ) as ScheduleCodeLanguage;
      if (!VALID_LANGS.has(codeLanguage)) {
        res.status(400).json({
          success: false,
          error: "codeLanguage must be 'none', 'bash', 'python', or 'node'.",
        });
        return;
      }
      const code =
        codeLanguage === "none"
          ? null
          : body.code !== undefined
            ? String(body.code)
            : sched.code;
      if (codeLanguage !== "none" && (!code || !code.trim())) {
        res.status(400).json({
          success: false,
          error: "Code content is required when a code runtime is selected.",
        });
        return;
      }
      if (codeLanguage !== "none" && req.principal) {
        const execPerm = await principalHasPermission(req.principal, identifier, "pc:exec");
        if (!execPerm.allowed) {
          res.status(403).json({
            success: false,
            error: "Forbidden: pc:exec permission is required to schedule code execution.",
          });
          return;
        }
      }
      const shutdownAfterCode =
        codeLanguage !== "none" &&
        (body.shutdownAfterCode !== undefined
          ? Boolean(body.shutdownAfterCode)
          : Boolean(sched.shutdownAfterCode));

      if (scheduleType === "cron") {
        const check = validateCronExpression(cronExpression ?? "");
        if (!check.valid) {
          res.status(400).json({ success: false, error: check.error || "Invalid cron expression." });
          return;
        }
      } else if (scheduleType === "interval") {
        if (!intervalMinutes || !Number.isInteger(intervalMinutes) || intervalMinutes < 1) {
          res.status(400).json({
            success: false,
            error: "intervalMinutes must be an integer >= 1.",
          });
          return;
        }
      } else if (scheduleType === "once") {
        if (!runAt && !shutdownAt) {
          res.status(400).json({
            success: false,
            error: "One-time schedules require a start time or shutdown time.",
          });
          return;
        }
        if (runAt && shutdownAt && shutdownAt.getTime() <= runAt.getTime()) {
          res.status(400).json({
            success: false,
            error: "Shutdown time must be later than start time.",
          });
          return;
        }
      }

      const now = new Date();
      const nextRunAt = computeNextRunAt(
        { enabled, scheduleType, cronExpression, intervalMinutes, runAt },
        now,
        true,
      );
      const pendingShutdownAt = !enabled
        ? null
        : scheduleType === "once" && !runAt && shutdownAt && shutdownAt.getTime() > now.getTime()
          ? shutdownAt
          : sched.pendingShutdownAt;

      await sched.update({
        name,
        enabled,
        scheduleType,
        cronExpression,
        intervalMinutes,
        runAt,
        shutdownAt,
        shutdownAfterMinutes: shutdownAfterCode ? null : shutdownAfterMinutes,
        codeLanguage,
        code,
        shutdownAfterCode,
        nextRunAt,
        pendingShutdownAt,
      });

      broadcast("schedule:updated", {
        containerName: identifier,
        scheduleId: sched.id,
        status: sched.lastStatus,
      });

      res.json({
        success: true,
        schedule: serializeSchedule(sched),
      });
    } catch (err) {
      res.status(400).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `DELETE /api/container/:identifier/schedules/:scheduleId`
 *
 * Deletes a schedule belonging to the target container and broadcasts `schedule:updated`.
 *
 * Auth: `authenticate`, `requirePermission("pc:lifecycle")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `scheduleId` — schedule UUID.
 * Response: `200 { success: true, message: "Schedule deleted." }`,
 * `404 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.delete(
  "/container/:identifier/schedules/:scheduleId",
  authenticate,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const scheduleId = String(req.params["scheduleId"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      const deleted = await PcSchedule.destroy({
        where: { id: scheduleId, containerName: identifier },
      });
      if (!deleted) {
        res.status(404).json({ success: false, error: "Schedule not found." });
        return;
      }
      broadcast("schedule:updated", {
        containerName: identifier,
        scheduleId,
        deleted: true,
      });
      res.json({ success: true, message: "Schedule deleted." });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `POST /api/container/:identifier/schedules/:scheduleId/run`
 *
 * Triggers a schedule immediately in the background (manual execution) without
 * waiting for its next scheduled timestamp.
 *
 * Auth: `authenticate`, `requirePermission("pc:lifecycle")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `scheduleId` — schedule UUID.
 * Response: `202 { success: true, message: string }`,
 * `404 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.post(
  "/container/:identifier/schedules/:scheduleId/run",
  authenticate,
  requirePermission("pc:lifecycle"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const scheduleId = String(req.params["scheduleId"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      const sched = await PcSchedule.findOne({
        where: { id: scheduleId, containerName: identifier },
      });
      if (!sched) {
        res.status(404).json({ success: false, error: "Schedule not found." });
        return;
      }

      // Execute asynchronously so long-running scripts don't time out the HTTP request
      void executeSchedule(sched.id, "manual");
      res.status(202).json({
        success: true,
        message: `Triggered schedule "${sched.name}".`,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `GET /api/container/:identifier/schedules/:scheduleId/runs`
 *
 * Returns the execution history (up to the 50 most recent runs) for a container schedule.
 *
 * Auth: `authenticate`, `requirePermission("pc:view")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `scheduleId` — schedule UUID.
 * Response: `200 { success: true, runs: ReturnType<typeof serializeRun>[] }`
 * or `500 { success: false, error: string }`.
 */
router.get(
  "/container/:identifier/schedules/:scheduleId/runs",
  authenticate,
  requirePermission("pc:view"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    const scheduleId = String(req.params["scheduleId"]);
    if (!validateIdentifier(identifier, res)) return;

    try {
      const runs = await PcScheduleRun.findAll({
        where: { scheduleId, containerName: identifier },
        order: [["startedAt", "DESC"]],
        limit: 50,
      });
      res.json({
        success: true,
        runs: runs.map(serializeRun),
      });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

export default router;
