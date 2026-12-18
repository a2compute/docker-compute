/**
 * Computer GUI automation routes.
 * All endpoints delegate to helpers/computerController.ts which uses docker exec
 * to run xdotool/scrot/python3 commands inside the target container.
 *
 * Base path: /api/v1/computers (mounted in index.ts)
 */

import { Router, Request, Response } from "express";
import { authenticate, requirePermission } from "../middleware/auth";
import { assertResourceUnlocked, auditAgentFromReq } from "../helpers/iamService";
import { logActivity } from "../helpers/activityLogger";
import {
  takeScreenshot,
  executeClick,
  executeMouseMove,
  executeMouseDown,
  executeMouseUp,
  executeType,
  executeKey,
  executeScroll,
  executeDrag,
  executeBash,
  executePython,
} from "../helpers/computerController";

const router = Router();

// Apply authentication middleware to all routes in this file
router.use(authenticate);

/**
 * Sends a standardized JSON error response for computer automation failures,
 * honoring `err.status` (e.g. `409` lock conflict), mapping `"not found"` errors
 * to `404`, and defaulting to `500`.
 *
 * @param err - Caught error value, optionally carrying an HTTP `status` code.
 * @param res - Express response object used to write the JSON error payload.
 * @returns Nothing; writes `{ success: false, message, error }` to `res`.
 */
function handleError(err: unknown, res: Response): void {
  const e = err as Error & { status?: number };
  const msg = e.message;
  const status = e.status ?? (msg.includes("not found") ? 404 : 500);
  res.status(status).json({ success: false, message: msg, error: msg });
}

/**
 * Extracts the verified principal name for activity audit logging, falling back
 * to request headers when running in bootstrap mode.
 *
 * @param req - Incoming Express request object.
 * @returns The principal/agent identifier string recorded in activity logs.
 */
function agentFrom(req: Request): string {
  return auditAgentFromReq(req);
}

/**
 * `GET /api/v1/computers/:id/screenshot`
 *
 * Captures a screenshot of the target container desktop and returns a public PNG URL.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:view")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, message: "Screenshot taken", data: ScreenshotResult }`
 * or error JSON via `handleError`.
 */
router.get("/:id/screenshot", requirePermission("pc:view"), async (req: Request, res: Response): Promise<void> => {
  const id = req.resolvedContainerName ?? String(req.params.id);
  try {
    const hostHeader =
      String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost:3000");
    const protoHeader = String(req.headers["x-forwarded-proto"] ?? req.protocol ?? "http");
    const result = await takeScreenshot(id, hostHeader, protoHeader);
    logActivity(id, { activityType: "screenshot", agent: agentFrom(req), command: "screenshot" });
    res.json({ success: true, message: "Screenshot taken", data: result });
  } catch (err) {
    handleError(err, res);
  }
});

/**
 * `POST /api/v1/computers/:id/click`
 *
 * Executes a mouse click at the specified screen coordinates inside the container
 * after verifying the `"gui"` advisory lock is not held by another principal.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:gui")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ x?: number, y?: number, button?: string }` (default button: `"left"`).
 * Response: `200 { success: true, message: "Click executed", data: unknown }`
 * or error JSON via `handleError` (`409` if GUI locked, `404` if not found).
 */
router.post("/:id/click", requirePermission("pc:gui"), async (req: Request, res: Response): Promise<void> => {
  const id = req.resolvedContainerName ?? String(req.params.id);
  try {
    await assertResourceUnlocked(id, "gui", req.principal!);
    const { x, y, button } = req.body ?? {};
    const result = await executeClick(id, { x, y, button });
    logActivity(id, { activityType: "click", agent: agentFrom(req), command: `click (${x},${y},${button ?? "left"})` });
    res.json({ success: true, message: "Click executed", data: result });
  } catch (err) {
    handleError(err, res);
  }
});

/**
 * `POST /api/v1/computers/:id/mousemove` (alias: `POST /api/v1/computers/:id/move`)
 *
 * Moves the container's mouse cursor to the given `(x, y)` coordinates after
 * checking the `"gui"` advisory lock.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:gui")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ x: number, y: number }`.
 * Response: `200 { success: true, message: "Mouse moved", data: unknown }`
 * or error JSON via `handleError`.
 */
router.post(
  ["/:id/mousemove", "/:id/move"],
  requirePermission("pc:gui"),
  async (req: Request, res: Response): Promise<void> => {
    const id = req.resolvedContainerName ?? String(req.params.id);
    try {
      await assertResourceUnlocked(id, "gui", req.principal!);
      const { x, y } = req.body ?? {};
      const result = await executeMouseMove(id, { x, y });
      res.json({ success: true, message: "Mouse moved", data: result });
    } catch (err) {
      handleError(err, res);
    }
  },
);

/**
 * `POST /api/v1/computers/:id/mousedown`
 *
 * Presses and holds a mouse button at `(x, y)` inside the container after
 * checking the `"gui"` advisory lock.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:gui")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ x?: number, y?: number, button?: string }` (default button: `"left"`).
 * Response: `200 { success: true, message: "Mouse button pressed", data: unknown }`
 * or error JSON via `handleError`.
 */
router.post("/:id/mousedown", requirePermission("pc:gui"), async (req: Request, res: Response): Promise<void> => {
  const id = req.resolvedContainerName ?? String(req.params.id);
  try {
    await assertResourceUnlocked(id, "gui", req.principal!);
    const { x, y, button } = req.body ?? {};
    const result = await executeMouseDown(id, { x, y, button });
    logActivity(id, { activityType: "mousedown", agent: agentFrom(req), command: `mousedown (${x},${y},${button ?? "left"})` });
    res.json({ success: true, message: "Mouse button pressed", data: result });
  } catch (err) {
    handleError(err, res);
  }
});

/**
 * `POST /api/v1/computers/:id/mouseup`
 *
 * Releases a pressed mouse button at `(x, y)` inside the container after
 * checking the `"gui"` advisory lock.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:gui")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ x?: number, y?: number, button?: string }` (default button: `"left"`).
 * Response: `200 { success: true, message: "Mouse button released", data: unknown }`
 * or error JSON via `handleError`.
 */
router.post("/:id/mouseup", requirePermission("pc:gui"), async (req: Request, res: Response): Promise<void> => {
  const id = req.resolvedContainerName ?? String(req.params.id);
  try {
    await assertResourceUnlocked(id, "gui", req.principal!);
    const { x, y, button } = req.body ?? {};
    const result = await executeMouseUp(id, { x, y, button });
    logActivity(id, { activityType: "mouseup", agent: agentFrom(req), command: `mouseup (${x},${y},${button ?? "left"})` });
    res.json({ success: true, message: "Mouse button released", data: result });
  } catch (err) {
    handleError(err, res);
  }
});

/**
 * `POST /api/v1/computers/:id/type`
 *
 * Types a text string into the focused window inside the container after
 * checking the `"gui"` advisory lock.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:gui")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ text: string }`.
 * Response: `200 { success: true, message: "Text typed", data: unknown }`
 * or error JSON via `handleError`.
 */
router.post("/:id/type", requirePermission("pc:gui"), async (req: Request, res: Response): Promise<void> => {
  const id = req.resolvedContainerName ?? String(req.params.id);
  try {
    await assertResourceUnlocked(id, "gui", req.principal!);
    const { text } = req.body ?? {};
    const result = await executeType(id, { text });
    logActivity(id, { activityType: "type", agent: agentFrom(req), command: String(text ?? "").slice(0, 200) });
    res.json({ success: true, message: "Text typed", data: result });
  } catch (err) {
    handleError(err, res);
  }
});

/**
 * `POST /api/v1/computers/:id/key`
 *
 * Sends a single key press or key combination inside the container after
 * checking the `"gui"` advisory lock.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:gui")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ key?: string, keys?: string[] }`.
 * Response: `200 { success: true, message: "Key sent", data: unknown }`
 * or error JSON via `handleError`.
 */
router.post("/:id/key", requirePermission("pc:gui"), async (req: Request, res: Response): Promise<void> => {
  const id = req.resolvedContainerName ?? String(req.params.id);
  try {
    await assertResourceUnlocked(id, "gui", req.principal!);
    const { key, keys } = req.body ?? {};
    const result = await executeKey(id, { key, keys });
    logActivity(id, { activityType: "key", agent: agentFrom(req), command: Array.isArray(keys) && keys.length ? keys.join("+") : String(key ?? "") });
    res.json({ success: true, message: "Key sent", data: result });
  } catch (err) {
    handleError(err, res);
  }
});

/**
 * `POST /api/v1/computers/:id/scroll`
 *
 * Scrolls at `(x, y)` inside the container using directional clicks or delta
 * offsets after checking the `"gui"` advisory lock.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:gui")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ x?: number, y?: number, direction?: string, amount?: number, deltaX?: number, deltaY?: number }`.
 * Response: `200 { success: true, message: "Scroll executed", data: unknown }`
 * or error JSON via `handleError`.
 */
router.post("/:id/scroll", requirePermission("pc:gui"), async (req: Request, res: Response): Promise<void> => {
  const id = req.resolvedContainerName ?? String(req.params.id);
  try {
    await assertResourceUnlocked(id, "gui", req.principal!);
    const { x, y, direction, amount, deltaX, deltaY } = req.body ?? {};
    const result = await executeScroll(id, { x, y, direction, amount, deltaX, deltaY });
    logActivity(id, { activityType: "scroll", agent: agentFrom(req), command: `scroll ${direction ?? "down"} x${amount ?? 1} at (${x ?? 0},${y ?? 0})` });
    res.json({ success: true, message: "Scroll executed", data: result });
  } catch (err) {
    handleError(err, res);
  }
});

/**
 * `POST /api/v1/computers/:id/drag`
 *
 * Performs a mouse drag gesture from `(startX, startY)` to `(endX, endY)` inside
 * the container after checking the `"gui"` advisory lock.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:gui")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ startX: number, startY: number, endX: number, endY: number, button?: string }`.
 * Response: `200 { success: true, message: "Drag executed", data: unknown }`
 * or error JSON via `handleError`.
 */
router.post("/:id/drag", requirePermission("pc:gui"), async (req: Request, res: Response): Promise<void> => {
  const id = req.resolvedContainerName ?? String(req.params.id);
  try {
    await assertResourceUnlocked(id, "gui", req.principal!);
    const { startX, startY, endX, endY, button } = req.body ?? {};
    const result = await executeDrag(id, { startX, startY, endX, endY, button });
    logActivity(id, { activityType: "drag", agent: agentFrom(req), command: `drag (${startX},${startY}) → (${endX},${endY})` });
    res.json({ success: true, message: "Drag executed", data: result });
  } catch (err) {
    handleError(err, res);
  }
});

/**
 * `POST /api/v1/computers/:id/bash`
 *
 * Executes a Bash command inside the container under the caller's granted OS user
 * and logs the command and output to activity history.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:exec")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ command: string }`.
 * Response: `200 { success: true, message: "Command executed", data: Record<string, unknown> }`
 * or error JSON via `handleError`.
 */
router.post("/:id/bash", requirePermission("pc:exec"), async (req: Request, res: Response): Promise<void> => {
  const id = req.resolvedContainerName ?? String(req.params.id);
  try {
    const { command } = req.body ?? {};
    const result = await executeBash(id, { command, user: req.grantedOsUser }) as Record<string, unknown>;
    logActivity(id, { activityType: "bash", agent: agentFrom(req), command: String(command ?? ""), output: String(result.output ?? ""), exitCode: Number(result.exitCode ?? 0) });
    res.json({ success: true, message: "Command executed", data: result });
  } catch (err) {
    handleError(err, res);
  }
});

/**
 * `POST /api/v1/computers/:id/python` (alias: `POST /api/v1/computers/:id/python_exec`)
 *
 * Executes Python code inside the container under the caller's granted OS user
 * and logs the execution to activity history.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:exec")`.
 * Path params: `id` — container name, UUID, or Docker ID.
 * Body: `{ code?: string, command?: string }`.
 * Response: `200 { success: true, message: "Python executed", data: Record<string, unknown> }`
 * or error JSON via `handleError`.
 */
router.post(
  ["/:id/python", "/:id/python_exec"],
  requirePermission("pc:exec"),
  async (req: Request, res: Response): Promise<void> => {
    const id = req.resolvedContainerName ?? String(req.params.id);
    try {
      const { code, command } = req.body ?? {};
      const result = await executePython(id, { code, command, user: req.grantedOsUser }) as Record<string, unknown>;
      logActivity(id, { activityType: "python", agent: agentFrom(req), command: String(code ?? command ?? ""), output: String(result.output ?? ""), exitCode: Number(result.exitCode ?? 0) });
      res.json({ success: true, message: "Python executed", data: result });
    } catch (err) {
      handleError(err, res);
    }
  },
);

export default router;
