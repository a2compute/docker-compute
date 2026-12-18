const { spawn, execFile } = require("child_process");

/**
 * Executes the Docker CLI with an explicit argument array (no shell interpolation).
 *
 * @param {string[]} args - Arguments passed directly to `docker`.
 * @returns {Promise<{ stdout: string, stderr: string }>} Captured stdout and stderr output from Docker.
 */
function runDockerCli(args) {
  return new Promise((resolve, reject) => {
    execFile("docker", args, { windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        const message = (stderr && stderr.trim()) || err.message;
        const wrapped = new Error(message);
        wrapped.code = err.code;
        wrapped.stdout = stdout;
        wrapped.stderr = stderr;
        reject(wrapped);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

/**
 * Parses the computerName to extract a valid Docker container name or ID.
 * Supports formats like "dockername_dockerID" (e.g. "ubuntunode_c564e55f2d6f"),
 * "dockerID", or "dockername".
 *
 * @param {string} computerName - The container's name or ID string.
 * @returns {string} The resolved Docker container identifier.
 * @example
 * ```js
 * const id = parseContainerIdentifier("ubuntunode_c564e55f2d6f");
 * // => "c564e55f2d6f"
 * ```
 */
function parseContainerIdentifier(computerName) {
  if (typeof computerName !== "string" || !computerName.trim()) {
    throw new Error("Computer name must be a non-empty string");
  }

  const trimmed = computerName.trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(trimmed)) {
    throw new Error("Invalid Docker container identifier");
  }

  if (trimmed.includes("_")) {
    const parts = trimmed.split("_");
    const possibleId = parts[parts.length - 1];

    // A docker container ID is a hex string (usually 12 or 64 characters)
    const isHexId = /^[a-fA-F0-9]{12,64}$/.test(possibleId);
    if (isHexId) {
      return possibleId;
    }
  }
  return trimmed;
}

/**
 * Executes a command inside a Docker container.
 *
 * @param {string} computerName - The identifier of the container (e.g. "ubuntunode_c564e55f2d6f").
 * @param {string} command - The command to execute (e.g. "cd /home && ls -la").
 * @param {boolean|object} [options=false] - If true, returns stdout. If an object, overrides configuration.
 * @param {boolean} [options.returnData=false] - Whether to capture and return stdout.
 * @param {string} [options.shell='/bin/sh'] - The shell to run inside the container.
 * @param {number} [options.timeout=0] - Command timeout in milliseconds (0 for no timeout).
 * @param {object} [options.env={}] - Additional environment variables inside the container.
 * @param {string} [options.user] - The container user to run the command as (e.g. "root", "alpine").
 * @param {string} [options.workdir] - The directory in the container to run the command from.
 * @returns {Promise<string|boolean>} Resolves to stdout string (if returnData is true) or true on success.
 * @example
 * ```js
 * const output = await executeCommand(
 *   "ubuntunode_c564e55f2d6f",
 *   "cd /home && ls -la",
 *   { returnData: true, user: "root" }
 * );
 * ```
 */
async function executeCommand(computerName, command, options = false) {
  const config = {
    returnData: false,
    shell: "/bin/sh",
    timeout: 0,
    env: {},
    user: "",
    workdir: "",
  };

  if (typeof options === "boolean") {
    config.returnData = options;
  } else if (options && typeof options === "object") {
    Object.assign(config, options);
  }

  const containerId = parseContainerIdentifier(computerName);

  return new Promise((resolve, reject) => {
    const dockerArgs = ["exec"];

    if (config.user) {
      dockerArgs.push("--user", config.user);
    }
    if (config.workdir) {
      dockerArgs.push("--workdir", config.workdir);
    }
    if (config.env && typeof config.env === "object") {
      for (const [key, value] of Object.entries(config.env)) {
        dockerArgs.push("--env", `${key}=${value}`);
      }
    }

    dockerArgs.push(containerId, config.shell, "-c", command);

    const child = spawn("docker", dockerArgs);

    let stdoutData = "";
    let stderrData = "";
    let timer;

    if (config.returnData) {
      child.stdout.on("data", (chunk) => {
        stdoutData += chunk.toString();
      });
    }

    child.stderr.on("data", (chunk) => {
      stderrData += chunk.toString();
    });

    if (config.timeout > 0) {
      timer = setTimeout(() => {
        child.kill();
        reject(new Error(`Command timed out after ${config.timeout}ms`));
      }, config.timeout);
    }

    child.on("close", (code) => {
      if (timer) clearTimeout(timer);

      if (code === 0) {
        resolve(config.returnData ? stdoutData : true);
      } else {
        const errMsg =
          stderrData.trim() || `Command failed with exit code ${code}`;
        const err = new Error(errMsg);
        err.code = code;
        err.stdout = stdoutData;
        err.stderr = stderrData;
        reject(err);
      }
    });

    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Spawns a command inside a Docker container and streams the output via callbacks.
 * Highly efficient for real-time applications or interactive terminal output.
 *
 * @param {string} computerName - The identifier of the container.
 * @param {string} command - The command to execute.
 * @param {object} [callbacks={}] - Output stream callbacks.
 * @param {function} [callbacks.onData] - Called with stdout or stderr data: `(data, streamType)`.
 * @param {function} [callbacks.onStdout] - Called with stdout data.
 * @param {function} [callbacks.onStderr] - Called with stderr data.
 * @param {function} [callbacks.onExit] - Called when the command process exits: `(exitCode)`.
 * @param {object} [options={}] - Custom execution options.
 * @param {string} [options.shell='/bin/sh'] - Shell to use.
 * @param {string} [options.user] - User to execute command as.
 * @param {string} [options.workdir] - Working directory inside the container.
 * @returns {import('child_process').ChildProcess} The spawned Node child process.
 * @example
 * ```js
 * const child = executeCommandStream(
 *   "ubuntunode_c564e55f2d6f",
 *   "ls -la",
 *   {
 *     onData: (data, streamType) => console.log(`${streamType}:`, data.toString()),
 *     onExit: (code) => console.log(`Exited with code ${code}`),
 *   },
 *   { user: "root", workdir: "/home" }
 * );
 * ```
 */
function executeCommandStream(
  computerName,
  command,
  callbacks = {},
  options = {},
) {
  const containerId = parseContainerIdentifier(computerName);
  const shell = options.shell || "/bin/sh";

  const dockerArgs = ["exec", "-i"];
  if (options.user) dockerArgs.push("--user", options.user);
  if (options.workdir) dockerArgs.push("--workdir", options.workdir);

  dockerArgs.push(containerId, shell, "-c", command);

  const child = spawn("docker", dockerArgs);

  if (callbacks.onStdout) {
    child.stdout.on("data", (data) => callbacks.onStdout(data));
  }
  if (callbacks.onStderr) {
    child.stderr.on("data", (data) => callbacks.onStderr(data));
  }
  if (callbacks.onData) {
    child.stdout.on("data", (data) => callbacks.onData(data, "stdout"));
    child.stderr.on("data", (data) => callbacks.onData(data, "stderr"));
  }
  if (callbacks.onExit) {
    child.on("close", (code) => callbacks.onExit(code));
  }

  return child;
}

/**
 * Checks if a Docker container is currently running.
 *
 * @param {string} computerName - The identifier of the container.
 * @returns {Promise<boolean>} True if running, false otherwise.
 * @example
 * ```js
 * const running = await isContainerRunning("ubuntunode_c564e55f2d6f");
 * ```
 */
async function isContainerRunning(computerName) {
  try {
    const containerId = parseContainerIdentifier(computerName);
    const { stdout } = await runDockerCli([
      "inspect",
      "-f",
      "{{.State.Running}}",
      containerId,
    ]);
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}

/**
 * Retrieves full metadata inspection of a Docker container.
 *
 * @param {string} computerName - The identifier of the container.
 * @returns {Promise<object>} Parsed Docker inspect metadata object for the container.
 * @example
 * ```js
 * const info = await getContainerInfo("ubuntunode_c564e55f2d6f");
 * console.log(info.State.Status);
 * ```
 */
async function getContainerInfo(computerName) {
  const containerId = parseContainerIdentifier(computerName);
  const { stdout } = await runDockerCli(["inspect", containerId]);
  const info = JSON.parse(stdout);
  return info[0];
}

/**
 * Copies a file or folder from the host machine into the container.
 *
 * @param {string} computerName - The identifier of the container.
 * @param {string} hostPath - Path to the file or directory on the host.
 * @param {string} containerPath - Target path inside the container.
 * @returns {Promise<boolean>} True on success.
 * @example
 * ```js
 * await copyToContainer("ubuntunode_c564e55f2d6f", "./script.sh", "/root/script.sh");
 * ```
 */
async function copyToContainer(computerName, hostPath, containerPath) {
  const containerId = parseContainerIdentifier(computerName);
  await runDockerCli(["cp", hostPath, `${containerId}:${containerPath}`]);
  return true;
}

/**
 * Copies a file or folder from the container to the host machine.
 *
 * @param {string} computerName - The identifier of the container.
 * @param {string} containerPath - Path to the file or directory inside the container.
 * @param {string} hostPath - Target path on the host.
 * @returns {Promise<boolean>} True on success.
 * @example
 * ```js
 * await copyFromContainer("ubuntunode_c564e55f2d6f", "/root/output.txt", "./output.txt");
 * ```
 */
async function copyFromContainer(computerName, containerPath, hostPath) {
  const containerId = parseContainerIdentifier(computerName);
  await runDockerCli(["cp", `${containerId}:${containerPath}`, hostPath]);
  return true;
}

/**
 * Detects an installed Chromium/Chrome binary inside the target container.
 *
 * @param {string} containerId - Validated container identifier.
 * @returns {Promise<string>} Path or executable name of the browser.
 */
async function detectContainerBrowser(containerId) {
  const browserDetectCmd =
    "which google-chrome || which chromium-browser || which chromium || which google-chrome-stable";
  try {
    const stdout = await executeCommand(containerId, browserDetectCmd, true);
    if (typeof stdout === "string" && stdout.trim()) {
      return stdout.trim().split(/\r?\n/)[0];
    }
  } catch (e) {
    console.warn(
      `Browser auto-detection failed, defaulting to google-chrome: ${e.message}`,
    );
  }
  return "google-chrome";
}

/**
 * Uses a headless browser inside a container to visit a URL and return its DOM HTML.
 * Passes the browser executable and URL as direct argv entries (no shell interpolation).
 *
 * @param {string} computerName - The identifier of the container.
 * @param {string} url - The URL to fetch.
 * @returns {Promise<string>} Rendered DOM markup.
 * @example
 * ```js
 * const html = await visitUrl("ubuntunode_c564e55f2d6f", "https://example.com");
 * ```
 */
async function visitUrl(computerName, url) {
  const containerId = parseContainerIdentifier(computerName);
  if (typeof url !== "string" || !url.trim() || url.includes("\0")) {
    throw new Error("URL must be a valid non-empty string");
  }

  const browserExecutable = await detectContainerBrowser(containerId);
  const { stdout } = await runDockerCli([
    "exec",
    containerId,
    browserExecutable,
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--dump-dom",
    url,
  ]);
  return stdout;
}

/**
 * Opens a URL in the browser inside the VNC desktop environment (visible on noVNC).
 * This runs the browser process in the background (detached) so that it doesn't block the Node execution.
 * Passes browser executable and URL as positional shell parameters to prevent command injection.
 *
 * @param {string} computerName - The identifier of the container.
 * @param {string} url - The URL to open.
 * @returns {Promise<boolean>} Resolves to true when the launch command is successfully triggered.
 * @example
 * ```js
 * await openBrowser("ubuntunode_c564e55f2d6f", "https://example.com");
 * ```
 */
async function openBrowser(computerName, url) {
  const containerId = parseContainerIdentifier(computerName);
  if (typeof url !== "string" || !url.trim() || url.includes("\0")) {
    throw new Error("URL must be a valid non-empty string");
  }

  const browserExecutable = await detectContainerBrowser(containerId);

  const launchScript = [
    "DISPLAY_NUM=$(ls /tmp/.X11-unix/ 2>/dev/null | grep -E '^X[0-9]+$' | head -n 1 | sed 's/^X//')",
    'if [ -n "$DISPLAY_NUM" ]; then export DISPLAY=":$DISPLAY_NUM"; else export DISPLAY=":1"; fi',
    'nohup "$1" --no-sandbox --disable-gpu --disable-dev-shm-usage "$2" >/dev/null 2>&1 &',
  ].join("\n");

  await runDockerCli([
    "exec",
    containerId,
    "/bin/sh",
    "-c",
    launchScript,
    "--",
    browserExecutable,
    url,
  ]);
  return true;
}

module.exports = {
  executeCommand,
  executeCommandStream,
  isContainerRunning,
  getContainerInfo,
  copyToContainer,
  copyFromContainer,
  parseContainerIdentifier,
  visitUrl,
  openBrowser,
};

// --- Demonstration block when run directly ---
if (require.main === module) {
  (async () => {
    console.log("noSDK app initialized.");

    // Auto-detect a running container for demonstration
    let targetContainer = "ubuntunode_c564e55f2d6f"; // default fallback from example
    try {
      const { stdout } = await runDockerCli([
        "ps",
        "--format",
        "{{.Names}}_{{.ID}}",
      ]);
      if (stdout.trim()) {
        const containers = stdout.trim().split("\n");
        targetContainer = containers[0]; // pick the first active container
        console.log(`Detected running container: ${targetContainer}`);
      } else {
        console.log(
          `No active containers detected. Running offline test using fallback: ${targetContainer}`,
        );
      }
    } catch {
      console.log(
        `No active containers detected. Running offline test using fallback: ${targetContainer}`,
      );
    }

    console.log(`\n--- Test 1: executeCommand with return_data = true ---`);
    try {
      const output = await executeCommand(
        targetContainer,
        "cd /home && ls -la",
        true,
      );
      console.log("Stdout output successfully retrieved:");
      console.log(output);
    } catch (error) {
      console.error("Test 1 Failed as expected if container doesn't exist:");
      console.error(error.message);
    }

    console.log(`\n--- Test 2: executeCommand with return_data = false ---`);
    try {
      const success = await executeCommand(
        targetContainer,
        "echo 'hello world'",
        false,
      );
      console.log(`Command execution success status: ${success}`);
    } catch (error) {
      console.error("Test 2 Failed:");
      console.error(error.message);
    }

    console.log(`\n--- Test 3: isContainerRunning ---`);
    const running = await isContainerRunning(targetContainer);
    console.log(`Is container active? ${running}`);

    //   test 4: make dir
    console.log(`\n--- Test 4: make directory ---`);
    try {
      const tempDir = `/home/test_dir_${Date.now()}`;
      await executeCommand(targetContainer, `mkdir ${tempDir}`);
      console.log(`Directory created successfully`);
    } catch (error) {
      console.error(`Test 4 Failed:`);
      console.error(error.message);
    }

    //   test 6: open browser in VNC
    console.log(`\n--- Test 6: open browser in VNC ---`);
    try {
      await openBrowser(targetContainer, "https://www.youtube.com");
      console.log(`Browser GUI opened successfully inside the VNC screen!`);
    } catch (error) {
      console.error(`Test 6 Failed:`);
      console.error(error.message);
    }
  })();
}
