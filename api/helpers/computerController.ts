/**
 * Computer GUI automation controller.
 * All operations run inside Docker containers via `docker exec`.
 * Uses xdotool for mouse/keyboard control and scrot/ffmpeg for screenshots.
 */

import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { UPLOADS_DIR } from "../paths";
import { dockerRun } from "./dockerCli";
import type {
  CommandResult,
  ScreenshotResult,
  MouseButton,
  ScrollDirection,
} from "../types";

const screenshotsDir = path.join(UPLOADS_DIR, "screenshots");

// Ensure screenshots directory exists at startup
if (!fs.existsSync(screenshotsDir)) {
  fs.mkdirSync(screenshotsDir, { recursive: true });
}

// --- Internal helpers ---

/**
 * Shell snippet prepended to every xdotool command.
 * Auto-detects the X11 display inside the container by looking for active
 * sockets in /tmp/.X11-unix/; falls back to :99 if none is found.
 */
const DISPLAY_CMD =
  `export DISPLAY=$(ls /tmp/.X11-unix/X* 2>/dev/null | head -n1 | sed 's|.*/X|:|'); ` +
  `if [ -z "$DISPLAY" ]; then DISPLAY=:99; fi; `;

/**
 * Maps developer-friendly key names to X11 `xdotool` keysyms, supporting compound chords
 * separated by `+` (e.g., `"ctrl+c"` -> `"Control_L+c"`).
 *
 * @param key - Key or key-chord string in any case (e.g., `"enter"`, `"ctrl+c"`, `"Return"`).
 * @returns X11 `xdotool`-compatible keysym string.
 */
function mapX11Key(key: string): string {
  const keyMap: Record<string, string> = {
    enter: "Return",
    return: "Return",
    esc: "Escape",
    escape: "Escape",
    backspace: "BackSpace",
    tab: "Tab",
    space: "space",
    ctrl: "Control_L",
    control: "Control_L",
    alt: "Alt_L",
    shift: "Shift_L",
    up: "Up",
    down: "Down",
    left: "Left",
    right: "Right",
  };

  return String(key || "")
    .split("+")
    .map((p) => {
      const t = p.trim();
      return keyMap[t.toLowerCase()] ?? t;
    })
    .join("+");
}

/**
 * Returns a minimal valid 100x100 PNG buffer used as a fallback when desktop screenshot capture fails.
 *
 * @returns Raw PNG bytes as a Node.js `Buffer`.
 */
function createDummyPngBuffer(): Buffer {
  const base64 =
    "iVBORw0KGgoAAAANSUhEUgAAAGQAAABkCAYAAABw4pVUAAAABHNCSVQICAgIfAhkiAAAAAlwSFlzAAAOxAAADsQBlSsOGwAAADhJREFUeJztwQENAAAAwqD3T20PBxQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwKMB0kwAAcaZgqAAAAAASUVORK5CYII=";
  return Buffer.from(base64, "base64");
}

/**
 * Executes a Bash command inside a container via `docker exec`, optionally as a non-root Linux user.
 * Always resolves to a {@link CommandResult} instead of rejecting on process errors.
 *
 * @param identifier - Target container name or short Docker ID.
 * @param command - Shell command string passed to `/bin/bash -c`.
 * @param user - Optional non-root Linux username passed to `docker exec --user`.
 * @returns A promise resolving to `{ success, output, exitCode }`.
 */
function execDockerCommand(
  identifier: string,
  command: string,
  user?: string | null,
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const args = ["exec"];
    if (user && user !== "root") {
      args.push("--user", user);
    }
    args.push(identifier, "/bin/bash", "-c", command);

    const proc = spawn("docker", args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (c: Buffer) => { stdout += c.toString(); });
    proc.stderr.on("data", (c: Buffer) => { stderr += c.toString(); });
    proc.on("error", (err) => {
      resolve({ success: false, output: err.message, exitCode: 1 });
    });
    proc.on("close", (code) => {
      const output = (stdout + stderr).trim();
      const exitCode = code ?? 0;
      resolve({ success: exitCode === 0, output, exitCode });
    });
  });
}

/**
 * Confirms that a Docker container exists via `docker inspect`, throwing an Error if absent.
 *
 * @param identifier - Container name or short Docker ID to check.
 * @returns A promise that resolves if the container exists or rejects if not found.
 */
async function verifyContainer(identifier: string): Promise<void> {
  try {
    await dockerRun(["inspect", identifier]);
  } catch {
    throw new Error(`Container "${identifier}" not found`);
  }
}

// --- Exported controller functions ---

/**
 * Captures a compressed PNG screenshot of a container's X11 desktop (`scrot`, `import`, or `ffmpeg`),
 * saves it under `api/uploads/screenshots/`, and returns its public URL (falling back to a dummy PNG on failure).
 *
 * @param identifier - Container name or short Docker ID to capture.
 * @param hostHeader - Value of the `Host` or `X-Forwarded-Host` header used to construct the image URL. Defaults to `"localhost:3000"`.
 * @param protocolHeader - Optional `X-Forwarded-Proto` header used to select `"https"` or `"http"`.
 * @returns A promise resolving to a {@link ScreenshotResult} containing the public image URL and timestamp.
 *
 * @example
 * ```ts
 * const shot = await takeScreenshot("dev-pc", "localhost:3000", "http");
 * ```
 */
export async function takeScreenshot(
  identifier: string,
  hostHeader = "localhost:3000",
  protocolHeader?: string,
): Promise<ScreenshotResult> {
  await verifyContainer(identifier);

  const filename = `screenshot_${identifier}_${Date.now()}.png`;
  const targetPath = path.join(screenshotsDir, filename);

  const cmd =
    `${DISPLAY_CMD}` +
    `rm -f /tmp/screen.png /tmp/screen_opt.png 2>/dev/null; ` +
    `(scrot -o /tmp/screen.png || import -window root /tmp/screen.png || ffmpeg -y -f x11grab -i $DISPLAY -vframes 1 /tmp/screen.png) 2>/dev/null; ` +
    `if [ -f /tmp/screen.png ]; then ` +
    `  if command -v convert >/dev/null 2>&1; then ` +
    `    convert /tmp/screen.png -resize '1024x768>' -quality 75 /tmp/screen.png 2>/dev/null; ` +
    `    if [ $(wc -c < /tmp/screen.png 2>/dev/null || echo 0) -gt 150000 ]; then ` +
    `      convert /tmp/screen.png -resize '800x600>' -colors 256 /tmp/screen.png 2>/dev/null; ` +
    `    fi; ` +
    `  elif command -v ffmpeg >/dev/null 2>&1; then ` +
    `    ffmpeg -y -i /tmp/screen.png -vf "scale='min(1024,iw)':-2" /tmp/screen_opt.png 2>/dev/null && mv /tmp/screen_opt.png /tmp/screen.png 2>/dev/null; ` +
    `  fi; ` +
    `fi; ` +
    `(base64 -w 0 /tmp/screen.png 2>/dev/null || base64 /tmp/screen.png)`;

  const result = await execDockerCommand(identifier, cmd);

  let saved = false;
  if (result.success && result.output.length > 100) {
    try {
      const clean = result.output.replace(/[^A-Za-z0-9+/=]/g, "");
      const buf = Buffer.from(clean, "base64");
      if (buf.length > 500) {
        fs.writeFileSync(targetPath, buf);
        saved = true;
      }
    } catch (_) {
      // fall through to dummy
    }
  }

  if (!saved) {
    fs.writeFileSync(targetPath, createDummyPngBuffer());
  }

  const cleanHost = (hostHeader || "localhost:3000").split(",")[0].trim();
  const forwardedProto = (protocolHeader ?? "").split(",")[0].trim().toLowerCase();
  const protocol = forwardedProto === "https" ? "https" : "http";
  const imageUrl = `${protocol}://${cleanHost}/screenshots/${filename}`;

  return { success: true, computerId: identifier, image: imageUrl, timestamp: new Date().toISOString() };
}

/** Options for click / mousedown / mouseup operations. */
export interface MouseActionOpts {
  x?: number;
  y?: number;
  button?: MouseButton;
}

/**
 * Moves the mouse cursor to `(x, y)` and performs a mouse button click inside the container.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Click options specifying `x`, `y`, and `button` (`"left"`, `"middle"`, or `"right"`).
 * @returns A promise resolving to a structured click confirmation payload.
 *
 * @example
 * ```ts
 * await executeClick("dev-pc", { x: 400, y: 300, button: "left" });
 * ```
 */
export async function executeClick(
  identifier: string,
  { x = 0, y = 0, button = "left" }: MouseActionOpts = {},
): Promise<object> {
  await verifyContainer(identifier);
  const btn = button === "right" ? 3 : button === "middle" ? 2 : 1;
  await execDockerCommand(identifier, `${DISPLAY_CMD}xdotool mousemove ${x} ${y} click ${btn}`);
  return { success: true, action: "click", computerId: identifier, x, y, button };
}

/**
 * Moves the mouse cursor to `(x, y)` inside the container without clicking.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Target cursor coordinates (`x`, `y`).
 * @returns A promise resolving to a structured mousemove confirmation payload.
 *
 * @example
 * ```ts
 * await executeMouseMove("dev-pc", { x: 512, y: 384 });
 * ```
 */
export async function executeMouseMove(
  identifier: string,
  { x = 0, y = 0 }: { x?: number; y?: number } = {},
): Promise<object> {
  await verifyContainer(identifier);
  await execDockerCommand(identifier, `${DISPLAY_CMD}xdotool mousemove ${x} ${y}`);
  return { success: true, action: "mousemove", computerId: identifier, x, y };
}

/**
 * Presses and holds a mouse button inside the container without releasing it, optionally moving first.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Optional target coordinates (`x`, `y`) and mouse `button` to press.
 * @returns A promise resolving to a structured mousedown confirmation payload.
 *
 * @example
 * ```ts
 * await executeMouseDown("dev-pc", { x: 200, y: 200, button: "left" });
 * ```
 */
export async function executeMouseDown(
  identifier: string,
  { x, y, button = "left" }: MouseActionOpts = {},
): Promise<object> {
  await verifyContainer(identifier);
  const btn = button === "right" ? 3 : button === "middle" ? 2 : 1;
  const move =
    x !== undefined && y !== undefined ? `mousemove ${x} ${y} ` : "";
  await execDockerCommand(identifier, `${DISPLAY_CMD}xdotool ${move}mousedown ${btn}`);
  return { success: true, action: "mousedown", computerId: identifier, x, y, button };
}

/**
 * Releases a mouse button inside the container, optionally moving to `(x, y)` first.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Optional target coordinates (`x`, `y`) and mouse `button` to release.
 * @returns A promise resolving to a structured mouseup confirmation payload.
 *
 * @example
 * ```ts
 * await executeMouseUp("dev-pc", { x: 400, y: 400, button: "left" });
 * ```
 */
export async function executeMouseUp(
  identifier: string,
  { x, y, button = "left" }: MouseActionOpts = {},
): Promise<object> {
  await verifyContainer(identifier);
  const btn = button === "right" ? 3 : button === "middle" ? 2 : 1;
  const move =
    x !== undefined && y !== undefined ? `mousemove ${x} ${y} ` : "";
  await execDockerCommand(identifier, `${DISPLAY_CMD}xdotool ${move}mouseup ${btn}`);
  return { success: true, action: "mouseup", computerId: identifier, x, y, button };
}

/**
 * Types a text string into the currently focused X11 window via `xdotool type`.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Options containing the `text` string to type.
 * @returns A promise resolving to a structured type confirmation payload.
 *
 * @example
 * ```ts
 * await executeType("dev-pc", { text: "echo hello" });
 * ```
 */
export async function executeType(
  identifier: string,
  { text = "" }: { text?: string } = {},
): Promise<object> {
  await verifyContainer(identifier);
  const safe = String(text).replace(/'/g, "'\\''");
  await execDockerCommand(identifier, `${DISPLAY_CMD}xdotool type --delay 20 '${safe}'`);
  return { success: true, action: "type", computerId: identifier, text };
}

/**
 * Sends a key press or chord (e.g., `"ctrl+c"`, `"Return"`, `["alt", "Tab"]`) into the container
 * via `xdotool key`.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Options specifying either a single `key` string or a `keys` array joined with `+`.
 * @returns A promise resolving to a structured key confirmation payload.
 *
 * @example
 * ```ts
 * await executeKey("dev-pc", { key: "ctrl+s" });
 * ```
 */
export async function executeKey(
  identifier: string,
  { key = "", keys = [] }: { key?: string; keys?: string[] } = {},
): Promise<object> {
  await verifyContainer(identifier);
  const raw = keys && keys.length > 0 ? keys.join("+") : key;
  const mapped = mapX11Key(raw);
  await execDockerCommand(identifier, `${DISPLAY_CMD}xdotool key --delay 50 '${mapped}'`);
  return { success: true, action: "key", computerId: identifier, key: raw || mapped };
}

/** Options for the scroll operation. */
export interface ScrollOpts {
  x?: number;
  y?: number;
  direction?: ScrollDirection;
  amount?: number;
  deltaX?: number;
  deltaY?: number;
}

/**
 * Scrolls the desktop viewport at `(x, y)` inside the container using `xdotool` scroll button clicks.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Scroll position (`x`, `y`), `direction`, `amount`, and optional `deltaX`/`deltaY`.
 * @returns A promise resolving to a structured scroll confirmation payload.
 *
 * @example
 * ```ts
 * await executeScroll("dev-pc", { x: 500, y: 400, direction: "down", amount: 3 });
 * ```
 */
export async function executeScroll(
  identifier: string,
  {
    x = 0,
    y = 0,
    direction = "down",
    amount = 1,
    deltaX = 0,
    deltaY = 0,
  }: ScrollOpts = {},
): Promise<object> {
  await verifyContainer(identifier);
  let btn = 5;
  if (direction === "up" || deltaY < 0) btn = 4;
  else if (direction === "left" || deltaX < 0) btn = 6;
  else if (direction === "right" || deltaX > 0) btn = 7;
  const repeat = Math.max(1, Math.abs(amount || deltaY || deltaX || 1));
  await execDockerCommand(
    identifier,
    `${DISPLAY_CMD}xdotool mousemove ${x} ${y} click --repeat ${repeat} --delay 50 ${btn}`,
  );
  return { success: true, action: "scroll", computerId: identifier, x, y, direction, amount: repeat };
}

/** Options for the drag operation. */
export interface DragOpts {
  startX?: number;
  startY?: number;
  endX?: number;
  endY?: number;
  button?: "left" | "right";
}

/**
 * Performs a mouse drag from `(startX, startY)` to `(endX, endY)` while holding the chosen button.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Drag start/end coordinates and mouse button (`"left"` or `"right"`).
 * @returns A promise resolving to a structured drag confirmation payload.
 *
 * @example
 * ```ts
 * await executeDrag("dev-pc", { startX: 100, startY: 100, endX: 300, endY: 250 });
 * ```
 */
export async function executeDrag(
  identifier: string,
  { startX = 0, startY = 0, endX = 0, endY = 0, button = "left" }: DragOpts = {},
): Promise<object> {
  await verifyContainer(identifier);
  const btn = button === "right" ? 3 : 1;
  const cmd =
    `${DISPLAY_CMD}xdotool mousemove ${startX} ${startY} sleep 0.2 ` +
    `mousedown ${btn} sleep 0.5 mousemove --sync ${endX} ${endY} sleep 0.5 mouseup ${btn}`;
  await execDockerCommand(identifier, cmd);
  return { success: true, action: "drag", computerId: identifier, startX, startY, endX, endY, button };
}

/**
 * Executes a Bash command inside the container and returns its combined output and exit code.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Options containing the shell `command` string and optional Linux `user`.
 * @returns A promise resolving to `{ success, computerId, command, output, exitCode }` (or an error payload when empty).
 *
 * @example
 * ```ts
 * const res = await executeBash("dev-pc", { command: "uname -a" });
 * ```
 */
export async function executeBash(
  identifier: string,
  { command = "", user }: { command?: string; user?: string | null } = {},
): Promise<object> {
  await verifyContainer(identifier);
  if (!command)
    return { success: false, computerId: identifier, error: "command is required", output: "" };
  const result = await execDockerCommand(identifier, command, user);
  return { success: result.success, computerId: identifier, command, output: result.output, exitCode: result.exitCode };
}

/**
 * Executes a Python 3 snippet inside the container via `python3 -c` and returns its output and exit code.
 *
 * @param identifier - Container name or short Docker ID.
 * @param opts - Options providing Python source via `code` or `command` and an optional Linux `user`.
 * @returns A promise resolving to `{ success, computerId, code, output, exitCode }` (or an error payload when empty).
 *
 * @example
 * ```ts
 * const res = await executePython("dev-pc", { code: "print(2 + 2)" });
 * ```
 */
export async function executePython(
  identifier: string,
  { code = "", command = "", user }: { code?: string; command?: string; user?: string | null } = {},
): Promise<object> {
  await verifyContainer(identifier);
  const pyCode = code || command;
  if (!pyCode)
    return { success: false, computerId: identifier, error: "code or command is required", output: "" };
  const safe = pyCode.replace(/'/g, "'\\''");
  const result = await execDockerCommand(identifier, `python3 -c '${safe}'`, user);
  return { success: result.success, computerId: identifier, code: pyCode, output: result.output, exitCode: result.exitCode };
}
