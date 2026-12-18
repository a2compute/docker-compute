/**
 * Container activity history route.
 *
 * Route:
 *   GET /api/container/:identifier/history
 *
 * Query params:
 *   tail  (integer) — return the last N activities (newest → oldest, re-sorted chronologically)
 *   head  (integer) — return the first N activities (oldest → newest)
 *
 * Both, one, or neither may be provided:
 *   - both omitted → defaults to last 20 activities
 *   - both provided → tail set + head set, combined
 */

import { Router, Request, Response } from "express";
import { validateIdentifier } from "../config";
import { queryHistory } from "../helpers/activityLogger";
import { authenticate, requirePermission } from "../middleware/auth";

const router = Router();

/**
 * `GET /api/container/:identifier/history`
 *
 * Returns the recorded activity history for a container, optionally sliced
 * from the newest end (`tail`), the oldest end (`head`), or both combined.
 *
 * Auth: `authenticate`, `requirePermission("pc:view")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Query params:
 * - `tail` (optional positive integer) — return the last N activities.
 * - `head` (optional positive integer) — return the first N activities.
 * Response: `200 { success: true, history: ActivityEntry[] }`,
 * `400 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.get(
  "/container/:identifier/history",
  authenticate,
  requirePermission("pc:view"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;

    const tailParam = req.query.tail !== undefined
      ? parseInt(String(req.query.tail), 10)
      : undefined;
    const headParam = req.query.head !== undefined
      ? parseInt(String(req.query.head), 10)
      : undefined;

    // Reject non-integer or negative values
    if (tailParam !== undefined && (isNaN(tailParam) || tailParam < 1)) {
      res.status(400).json({ success: false, error: "--tail must be a positive integer" });
      return;
    }
    if (headParam !== undefined && (isNaN(headParam) || headParam < 1)) {
      res.status(400).json({ success: false, error: "--head must be a positive integer" });
      return;
    }

    try {
      const history = await queryHistory(identifier, {
        tail: tailParam,
        head: headParam,
      });
      res.json({ success: true, history });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

export default router;
