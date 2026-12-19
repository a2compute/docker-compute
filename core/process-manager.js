/**
 * Cross-platform service lifecycle manager for the A2Compute API and UI.
 *
 * Replaces the Unix-only scripts/start.sh and scripts/stop.sh with a Node.js
 * implementation that works on Linux, macOS, and Windows.
 *
 * PID files are written to the workspace root so they are compatible with the
 * existing bash scripts — both can coexist without conflict.
 */

"use strict";

const { spawn, execSync } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");

const {
  WORKSPACE_ROOT,
  LOGS_DIR,
  PID_FILE_API,
  PID_FILE_UI,
} = require("./paths");
const { loadConfigFile, normalizeUrl } = require("./config");

const API_PORT = process.env.PORT || 3813;
const UI_PORT = 3737;
const LOCAL_API_URL = `http://localhost:${API_PORT}`;
const LOCAL_UI_URL = `http://localhost:${UI_PORT}`;

/**
 * Resolves the display/public API and UI URLs from env or `~/.a2compute/config.json`,
 * falling back to the local `localhost` port URLs when unconfigured.
 *
 * @returns {{ apiUrl: string, uiUrl: string, apiUrlSource: "env" | "config" | "default", uiUrlSource: "env" | "config" | "default" }} Resolved API and UI URLs plus their source.
 */
function resolveDisplayUrls() {
  const file = loadConfigFile();
  const envApi = normalizeUrl(process.env.A2COMPUTE_API_URL);
  const fileApi = normalizeUrl(file.url);
  const envUi = normalizeUrl(process.env.A2COMPUTE_UI_URL);
  const fileUi = normalizeUrl(file.uiUrl);
  return {
    apiUrl: envApi || fileApi || LOCAL_API_URL,
    uiUrl: envUi || fileUi || LOCAL_UI_URL,
    apiUrlSource: envApi ? "env" : fileApi ? "config" : "default",
    uiUrlSource: envUi ? "env" : fileUi ? "config" : "default",
  };
}

// --- Internal helpers ---

/**
 * Checks whether a given process ID corresponds to a currently running process.
 *
 * @param {number} pid - Operating system process ID to probe.
 * @returns {boolean} True if the process is alive (or exists under another user), false otherwise.
 */
function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM = process exists but belongs to another user — still alive
    return err.code === "EPERM";
  }
}

/**
 * Reads an integer process ID from a PID file.
 *
 * @param {string} file - Filesystem path to the PID file.
 * @returns {number | null} Parsed PID integer, or `null` if the file is missing or invalid.
 */
function readPid(file) {
  try {
    const pid = parseInt(fs.readFileSync(file, "utf8").trim(), 10);
    return Number.isFinite(pid) ? pid : null;
  } catch {
    return null;
  }
}

/**
 * Terminates a running process gracefully (SIGTERM then SIGKILL on Unix, or `taskkill /F /T` on Windows).
 *
 * @param {number} pid - Operating system process ID to terminate.
 * @returns {Promise<void>} Resolves once the process has stopped or been force-killed.
 */
async function killGracefully(pid) {
  if (!isAlive(pid)) return;

  if (process.platform === "win32") {
    // Windows: taskkill /F /T kills the entire process tree immediately
    try {
      execSync(`taskkill /F /T /PID ${pid}`, { stdio: "ignore", windowsHide: true });
    } catch {
      // already dead
    }
    return;
  }

  // Unix: SIGTERM, poll for 3 s, then SIGKILL
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return;
  }

  for (let i = 0; i < 6; i++) {
    await sleep(500);
    if (!isAlive(pid)) return;
  }

  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // already gone
  }
}

/**
 * Delays execution for the specified duration.
 *
 * @param {number} ms - Duration to wait in milliseconds.
 * @returns {Promise<void>} Resolves after `ms` milliseconds have elapsed.
 */
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Polls an HTTP URL until it responds with any status code, the target process
 * exits, or the timeout elapses.
 *
 * @param {string} url - HTTP URL to probe for readiness.
 * @param {number} [timeoutMs=20000] - Maximum time in milliseconds to keep polling.
 * @param {number | null} [pid=null] - Optional PID to monitor; stops polling early if the process exits.
 * @returns {Promise<boolean>} Resolves to true when the server responds, or false on timeout/exit.
 */
function waitForHttp(url, timeoutMs = 20000, pid = null) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    let done = false;
    let retryTimer = null;

    function finish(result) {
      if (done) return;
      done = true;
      if (retryTimer) clearTimeout(retryTimer);
      resolve(result);
    }

    /**
     * Executes a single HTTP GET probe and schedules a single retry if not yet reachable.
     */
    function attempt() {
      if (done) return;
      if ((pid !== null && !isAlive(pid)) || Date.now() > deadline) {
        finish(false);
        return;
      }

      let attemptSettled = false;
      function scheduleRetry() {
        if (done || attemptSettled) return;
        attemptSettled = true;
        if ((pid !== null && !isAlive(pid)) || Date.now() > deadline) {
          finish(false);
          return;
        }
        retryTimer = setTimeout(attempt, 500);
      }

      const req = http.get(url, (res) => {
        res.resume();
        finish(true);
      });

      req.setTimeout(3000, () => {
        req.destroy();
        scheduleRetry();
      });

      req.on("error", () => scheduleRetry());
    }

    attempt();
  });
}

/**
 * Spawns a process detached from the parent so it survives terminal close.
 * Both stdout and stderr are appended to the given log file.
 *
 * @param {string} cmd - Executable name or path to spawn.
 * @param {string[]} args - Command-line arguments passed to the executable.
 * @param {object} opts - Spawn configuration options.
 * @param {string} [opts.cwd] - Working directory for the child process (defaults to `WORKSPACE_ROOT`).
 * @param {string} opts.logFile - File path where stdout and stderr output will be appended.
 * @returns {number} Operating system PID of the spawned process.
 */
function spawnDetached(cmd, args, { cwd, logFile }) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const logFd = fs.openSync(logFile, "a");

  const child = spawn(cmd, args, {
    detached: true,
    stdio: ["ignore", logFd, logFd],
    cwd: cwd || WORKSPACE_ROOT,
    windowsHide: true, // ignored on non-Windows
  });

  fs.closeSync(logFd); // close parent's copy; child retains its own
  child.unref(); // let parent exit without waiting
  return child.pid;
}

// --- Public API ---

/**
 * Starts the API and UI services as detached background processes.
 * Skips any service that is already running and waits up to 20 s for each service to become reachable.
 *
 * @typedef {{ running: boolean, pid: number | null, url: string, logFile: string }} ServiceInfo
 * @returns {Promise<{ api: ServiceInfo, ui: ServiceInfo }>} Readiness and metadata for both API and UI services.
 * @example
 * ```js
 * const { startServices } = require("a2compute-core").processManager;
 * const { api, ui } = await startServices();
 * console.log(api.url, ui.url);
 * ```
 */
async function startServices() {
  fs.mkdirSync(LOGS_DIR, { recursive: true });

  const existing = await getStatus();
  const apiLogFile = path.join(LOGS_DIR, "api.log");
  const uiLogFile = path.join(LOGS_DIR, "ui.log");

  // --- Build API TypeScript ---
  if (!existing.api.running) {
    const apiDir = path.join(WORKSPACE_ROOT, "api");
    console.log("  API  building TypeScript...");
    try {
      execSync("npx tsc", { cwd: apiDir, stdio: "pipe", windowsHide: true });
      console.log("  API  build complete");
    } catch (err) {
      const output = (err.stdout?.toString() || "") + (err.stderr?.toString() || "");
      console.error("  API  build failed:\n" + output.trim());
      throw new Error("TypeScript build failed — fix the errors above and try again.");
    }
  }

  // --- API ---
  let apiPid = existing.api.pid;
  if (existing.api.running) {
    console.log(`  API  already running  (PID ${apiPid})`);
  } else {
    const apiEntry = path.join(WORKSPACE_ROOT, "api", "dist", "index.js");
    apiPid = spawnDetached("node", [apiEntry], { logFile: apiLogFile });
    fs.writeFileSync(PID_FILE_API, String(apiPid));
    console.log(`  API  starting         (PID ${apiPid})`);
  }

  // --- UI ---
  let uiPid = existing.ui.pid;
  if (existing.ui.running) {
    console.log(`  UI   already running  (PID ${uiPid})`);
  } else {
    // Locate the vite binary regardless of whether npm hoisted it to the root
    // node_modules or kept it in ui/node_modules.  Vite 6 restricts package
    // exports, so we resolve package.json (always accessible) to get the
    // package root, then construct the path to bin/vite.js from there.
    const uiDir = path.join(WORKSPACE_ROOT, "ui");
    const vitePkgJson = require.resolve("vite/package.json", {
      paths: [uiDir],
    });
    const viteBin = path.join(path.dirname(vitePkgJson), "bin", "vite.js");
    uiPid = spawnDetached(
      "node",
      [viteBin, "--port", String(UI_PORT), "--host", "--strictPort"],
      { cwd: uiDir, logFile: uiLogFile },
    );
    fs.writeFileSync(PID_FILE_UI, String(uiPid));
    console.log(`  UI   starting         (PID ${uiPid})`);
  }

  // --- Wait for readiness ---
  console.log("");

  const [apiReady, uiReady] = await Promise.all([
    existing.api.running
      ? Promise.resolve(true)
      : waitForHttp(`${LOCAL_API_URL}/health`, 20000, apiPid),
    existing.ui.running
      ? Promise.resolve(true)
      : waitForHttp(LOCAL_UI_URL, 20000, uiPid),
  ]);

  if (!apiReady && apiPid) {
    if (!isAlive(apiPid)) {
      try {
        fs.unlinkSync(PID_FILE_API);
      } catch {}
      apiPid = null;
    } else {
      console.warn(
        `  API  process (PID ${apiPid}) is alive but did not respond at ${LOCAL_API_URL}/health — check ${apiLogFile} or port ${API_PORT} conflicts.`,
      );
    }
  }

  if (!uiReady && uiPid) {
    if (!isAlive(uiPid)) {
      try {
        fs.unlinkSync(PID_FILE_UI);
      } catch {}
      uiPid = null;
    } else {
      console.warn(
        `  UI   process (PID ${uiPid}) is alive but did not respond at ${LOCAL_UI_URL} — check ${uiLogFile} or port ${UI_PORT} conflicts.`,
      );
    }
  }

  const { apiUrl, uiUrl, apiUrlSource, uiUrlSource } = resolveDisplayUrls();

  return {
    api: {
      running: apiReady,
      pid: apiPid,
      url: apiUrl,
      urlSource: apiUrlSource,
      logFile: apiLogFile,
    },
    ui: {
      running: uiReady,
      pid: uiPid,
      url: uiUrl,
      urlSource: uiUrlSource,
      logFile: uiLogFile,
    },
  };
}

/**
 * Stops the API and UI services started by `startServices()` and removes their PID files.
 * Silently skips any service that is not running.
 *
 * @returns {Promise<void>} Resolves once both services have been stopped and PID files cleaned up.
 * @example
 * ```js
 * const { stopServices } = require("a2compute-core").processManager;
 * await stopServices();
 * ```
 */
async function stopServices() {
  const apiPid = readPid(PID_FILE_API);
  const uiPid = readPid(PID_FILE_UI);

  await Promise.all([
    (async () => {
      if (apiPid && isAlive(apiPid)) {
        await killGracefully(apiPid);
        console.log(`  Stopped API  (PID ${apiPid})`);
      } else {
        console.log("  API  was not running");
      }
      try {
        fs.unlinkSync(PID_FILE_API);
      } catch {}
    })(),
    (async () => {
      if (uiPid && isAlive(uiPid)) {
        await killGracefully(uiPid);
        console.log(`  Stopped UI   (PID ${uiPid})`);
      } else {
        console.log("  UI   was not running");
      }
      try {
        fs.unlinkSync(PID_FILE_UI);
      } catch {}
    })(),
  ]);
}

/**
 * Returns the current run state of both services without starting or stopping them.
 *
 * @returns {Promise<{ api: ServiceInfo, ui: ServiceInfo }>} Current status, PID, URL, and log file path for API and UI.
 * @example
 * ```js
 * const { getStatus } = require("a2compute-core").processManager;
 * const status = await getStatus();
 * console.log(status.api.running, status.ui.running);
 * ```
 */
async function getStatus() {
  const apiLogFile = path.join(LOGS_DIR, "api.log");
  const uiLogFile = path.join(LOGS_DIR, "ui.log");

  const apiPid = readPid(PID_FILE_API);
  const uiPid = readPid(PID_FILE_UI);
  const { apiUrl, uiUrl, apiUrlSource, uiUrlSource } = resolveDisplayUrls();

  return {
    api: {
      running: apiPid !== null && isAlive(apiPid),
      pid: apiPid,
      url: apiUrl,
      urlSource: apiUrlSource,
      logFile: apiLogFile,
    },
    ui: {
      running: uiPid !== null && isAlive(uiPid),
      pid: uiPid,
      url: uiUrl,
      urlSource: uiUrlSource,
      logFile: uiLogFile,
    },
  };
}

module.exports = { startServices, stopServices, getStatus };
