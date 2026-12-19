/**
 * Docker operation helpers.
 * All public functions return Promises and have no Express dependency.
 * Route handlers import these and translate results into HTTP responses.
 */

import {
  VNC_CONTAINER_PORT,
  AUDIO_CONTAINER_PORT,
  VNC_DEFAULT_RESOLUTION,
  DEFAULT_IMAGE_NAME,
  TERMINAL_IMAGE_NAME,
  MAX_BATCH_COUNT,
  SNAPSHOT_MOUNT_PATH,
  SNAPSHOT_VOLUME_PREFIX,
} from "../config";
import { dockerRun, execFilePromise, spawnDocker } from "./dockerCli";
import { termPortFor, audioPortFor, getUsedVncPorts } from "./portUtils";
import type { ContainerResult, ContainerSpec, ResumeResult } from "../types";

export { dockerRun, execFilePromise, spawnDocker };

/**
 * Builds the canonical Docker named volume identifier for a container's snapshot repository.
 *
 * @param containerName - Canonical container name.
 * @returns Docker volume name prefixed with {@link SNAPSHOT_VOLUME_PREFIX}.
 *
 * @example
 * ```ts
 * const vol = snapshotVolumeNameFor("dev-pc"); // "a2compute_dev-pc"
 * ```
 */
export function snapshotVolumeNameFor(containerName: string): string {
  return `${SNAPSHOT_VOLUME_PREFIX}${containerName}`;
}

/**
 * Ensures a persistent Docker named volume exists by running `docker volume create`.
 *
 * @param volumeName - Name of the Docker volume to create or ensure.
 * @returns A promise that resolves once Docker confirms the volume exists.
 *
 * @example
 * ```ts
 * await ensureSnapshotVolume("a2compute_dev-pc");
 * ```
 */
export async function ensureSnapshotVolume(volumeName: string): Promise<void> {
  await execFilePromise("docker", ["volume", "create", volumeName]);
}

/**
 * Removes a Docker named volume if present, ignoring `"No such volume"` errors.
 *
 * @param volumeName - Name of the Docker volume to delete.
 * @returns A promise resolving to `true` if the volume was removed, or `false` if it did not exist.
 *
 * @example
 * ```ts
 * const removed = await removeDockerVolume("a2compute_dev-pc");
 * ```
 */
export async function removeDockerVolume(volumeName: string): Promise<boolean> {
  try {
    await execFilePromise("docker", ["volume", "rm", volumeName]);
    return true;
  } catch (err) {
    const msg = (err as Error).message;
    if (msg.includes("No such volume")) return false;
    throw err;
  }
}

/**
 * Inspects a Docker container prior to deletion to capture its canonical name and all attached
 * named Docker volumes.
 *
 * @param identifier - Container name or short Docker ID to inspect.
 * @returns A promise resolving to `{ exists, name, volumes }` with deduplicated volume names.
 *
 * @example
 * ```ts
 * const { exists, volumes } = await inspectContainerVolumes("dev-pc");
 * ```
 */
export async function inspectContainerVolumes(identifier: string): Promise<{
  exists: boolean;
  name: string;
  volumes: string[];
}> {
  try {
    const raw = await execFilePromise("docker", ["inspect", identifier]);
    const parsed = JSON.parse(raw) as Array<{
      Name?: string;
      Mounts?: Array<{ Type?: string; Name?: string }>;
    }>;
    const entry = parsed[0];
    if (!entry) return { exists: false, name: identifier, volumes: [] };
    const rawName = entry.Name ?? identifier;
    const name = rawName.startsWith("/") ? rawName.slice(1) : rawName;
    const volumes = (entry.Mounts ?? [])
      .filter((m) => m.Type === "volume" && typeof m.Name === "string" && m.Name.length > 0)
      .map((m) => m.Name as string);
    return { exists: true, name, volumes: [...new Set(volumes)] };
  } catch (err) {
    const msg = (err as Error).message.toLowerCase();
    if (msg.includes("no such object") || msg.includes("no such container")) {
      return { exists: false, name: identifier, volumes: [] };
    }
    throw err;
  }
}

// --- Exported helpers ---

/**
 * Generates a random alphanumeric ASCII string of the requested length, used for auto-generated
 * VNC passwords when callers do not supply one.
 *
 * @param length - Desired output string length.
 * @returns Random alphanumeric string of length `length`.
 *
 * @example
 * ```ts
 * const password = generateRandomString(8);
 * ```
 */
export function generateRandomString(length: number): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let result = "";
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/**
 * Ensures the per-PC snapshot volume and launches a single desktop or terminal Docker container.
 *
 * @param spec - Container specification containing host port, name, type, image, password, and resolution.
 * @returns A promise resolving to a {@link ContainerResult} with the created container's runtime metadata.
 *
 * @example
 * ```ts
 * const pc = await runSingleContainer({ name: "dev-pc", port: 6080, type: "desktop" });
 * ```
 */
export async function runSingleContainer(spec: ContainerSpec): Promise<ContainerResult> {
  const { port, name, type, imageName: reqImageName, password: reqPassword, width, height } = spec;

  const parsedPort = typeof port === "string" ? parseInt(port, 10) : port;
  const termPort = termPortFor(parsedPort);
  const audioPort = audioPortFor(parsedPort);
  const cleanName = name.replace(/[^a-zA-Z0-9]/g, "");

  let selectedImage = DEFAULT_IMAGE_NAME;
  if (type === "terminal") selectedImage = TERMINAL_IMAGE_NAME;
  else if (reqImageName) selectedImage = reqImageName;

  const rawPw =
    reqPassword && typeof reqPassword === "string" && reqPassword.trim()
      ? reqPassword.trim()
      : generateRandomString(8);
  const cleanPassword = rawPw.replace(/"/g, "");

  const w = parseInt(String(width), 10);
  const h = parseInt(String(height), 10);
  const resolution =
    !isNaN(w) && !isNaN(h) && w > 0 && h > 0
      ? `${w}x${h}`
      : VNC_DEFAULT_RESOLUTION;

  const snapshotVolume = snapshotVolumeNameFor(cleanName);
  await ensureSnapshotVolume(snapshotVolume);

  const dockerArgs =
    type === "terminal"
      ? [
          "run", "-d",
          "-p", `${termPort}:7080`,
          "-v", `${snapshotVolume}:${SNAPSHOT_MOUNT_PATH}`,
          "--name", cleanName,
          "--hostname", cleanName,
          selectedImage,
        ]
      : [
          "run", "-d",
          "--shm-size=256m",
          "-e", `VNC_RESOLUTION=${resolution}`,
          "-p", `${parsedPort}:${VNC_CONTAINER_PORT}`,
          "-p", `${termPort}:7080`,
          "-p", `${audioPort}:${AUDIO_CONTAINER_PORT}`,
          "-v", `${snapshotVolume}:${SNAPSHOT_MOUNT_PATH}`,
          "--name", cleanName,
          "--hostname", cleanName,
          selectedImage,
          "--passwd", cleanPassword,
        ];

  let containerId: string;
  try {
    containerId = await execFilePromise("docker", dockerArgs);
  } catch (error) {
    console.error(`[docker] run failed for ${cleanName}: ${(error as Error).message}`);
    throw error;
  }

  const [rw, rh] = resolution.split("x").map(Number);
  return {
    containerId,
    name: cleanName,
    port: parsedPort,
    termPort,
    audioPort: type === "terminal" ? null : audioPort,
    password: cleanPassword,
    type: type ?? "desktop",
    width: rw || 1024,
    height: rh || 768,
    snapshotVolume,
  };
}

/**
 * Finds the first available VNC host port starting from {@link VNC_CONTAINER_PORT},
 * skipping any port whose VNC or derived terminal port is already bound.
 *
 * @returns A promise resolving to an available host VNC TCP port number.
 *
 * @example
 * ```ts
 * const vncPort = await findFreeVncPort();
 * ```
 */
export async function findFreeVncPort(): Promise<number> {
  const usedPorts = await getUsedVncPorts();
  let port = VNC_CONTAINER_PORT;
  while (usedPorts.has(port) || usedPorts.has(termPortFor(port))) port++;
  return port;
}

/** Options accepted by startBatchContainers(). */
export interface BatchContainerOptions {
  port?: number | string;
  name?: string;
  type?: string;
  count?: number | string;
  numberOfPCs?: number | string;
  imageName?: string;
  password?: string;
  width?: number | string;
  height?: number | string;
  /** Async callback invoked after each container is successfully created. */
  onContainer?: (c: ContainerResult) => Promise<void> | void;
}

/**
 * Creates one or more containers in parallel from a batch request, deduplicating names and
 * avoiding port collisions with a single upfront `docker ps -a` scan.
 *
 * @param options - Batch creation parameters including count, base name, starting port, type, and optional `onContainer` hook.
 * @returns A promise resolving to `{ containers }` containing the created {@link ContainerResult} list.
 *
 * @example
 * ```ts
 * const { containers } = await startBatchContainers({ name: "worker", count: 2, type: "desktop" });
 * ```
 */
export async function startBatchContainers(
  options: BatchContainerOptions,
): Promise<{ containers: ContainerResult[] }> {
  const {
    port,
    name,
    type,
    count,
    numberOfPCs,
    imageName: reqImageName,
    password: reqPassword,
    width,
    height,
    onContainer,
  } = options;

  const totalCount = parseInt(String(count || numberOfPCs || 1), 10);
  if (isNaN(totalCount) || totalCount < 1 || totalCount > MAX_BATCH_COUNT) {
    throw Object.assign(
      new Error(`Invalid count. Must be between 1 and ${MAX_BATCH_COUNT}.`),
      { status: 400 },
    );
  }

  let startPort = parseInt(String(port), 10);
  if (isNaN(startPort) || startPort < 1 || startPort > 65535)
    startPort = VNC_CONTAINER_PORT;

  const rawBaseName = name && name.trim() ? name.trim() : "";

  // Scan used ports AND names in a single docker call to avoid races
  const usedPorts = new Set<number>();
  const usedNames = new Set<string>();

  try {
    const stdout = await dockerRun([
      "ps",
      "-a",
      "--format",
      "{{.Names}}\t{{.Ports}}",
    ]);
    if (stdout) {
      for (const line of stdout.split("\n")) {
        const [containerName, portsInfo] = line.split("\t");
        if (containerName) usedNames.add(containerName.trim());
        if (portsInfo) {
          const matches = portsInfo.match(/0\.0\.0\.0:(\d+)->/g) ?? [];
          for (const m of matches) {
            const p = m.match(/0\.0\.0\.0:(\d+)->/);
            if (p?.[1]) usedPorts.add(parseInt(p[1], 10));
          }
        }
      }
    }
  } catch {
    // Ignore docker ps errors; start with empty sets
  }

  // Build specs with unique ports and names
  const specs: ContainerSpec[] = [];
  let currentPort = startPort;

  for (let i = 0; i < totalCount; i++) {
    while (
      usedPorts.has(currentPort) ||
      usedPorts.has(termPortFor(currentPort)) ||
      usedPorts.has(audioPortFor(currentPort))
    )
      currentPort++;

    const baseName =
      rawBaseName
        ? totalCount === 1 ? rawBaseName : `${rawBaseName}-${i + 1}`
        : `Computer-${currentPort}`;

    let finalName = baseName;
    let suffix = 1;
    while (usedNames.has(finalName)) finalName = `${baseName}-${suffix++}`;

    usedPorts.add(currentPort);
    usedPorts.add(termPortFor(currentPort));
    usedPorts.add(audioPortFor(currentPort));
    usedNames.add(finalName);

    specs.push({
      port: currentPort,
      name: finalName,
      type: (type as "desktop" | "terminal") || "desktop",
      imageName: reqImageName,
      password: reqPassword,
      width,
      height,
    });
    currentPort++;
  }

  const containers = await Promise.all(
    specs.map(async (spec) => {
      const c = await runSingleContainer(spec);
      if (typeof onContainer === "function") await onContainer(c);
      return c;
    }),
  );

  return { containers };
}

/**
 * Clones an existing container by committing its filesystem to a new image and launching a fresh
 * container with a newly generated password and dedicated snapshot volume.
 *
 * @param source - Source container name or short Docker ID to commit.
 * @param name - Desired base name prefix for the cloned container.
 * @param port - Desired host VNC port, or `null`/`undefined` to auto-assign a free port.
 * @param modelType - Runtime mode for the clone (`"desktop"` or `"terminal"`).
 * @returns A promise resolving to a {@link ContainerResult} describing the cloned container.
 *
 * @example
 * ```ts
 * const clone = await cloneContainer("dev-pc", "dev-pc", null, "desktop");
 * ```
 */
export async function cloneContainer(
  source: string,
  name: string,
  port: number | string | null | undefined,
  modelType: string,
): Promise<ContainerResult> {
  const targetPort =
    port && !isNaN(parseInt(String(port), 10))
      ? parseInt(String(port), 10)
      : await findFreeVncPort();

  const termPort = termPortFor(targetPort);
  const audioPort = audioPortFor(targetPort);
  const cleanName = name.replace(/[^a-zA-Z0-9]/g, "");
  const cloneImageName = `clone-${cleanName.toLowerCase()}:latest`;

  console.log(`[docker] committing ${source} -> ${cloneImageName}`);
  await dockerRun(["commit", source, cloneImageName]);

  const password = generateRandomString(8).replace(/"/g, "");
  const newName = `${cleanName}-clone-${Date.now()}`.replace(
    /[^a-zA-Z0-9_-]/g,
    "",
  );
  const snapshotVolume = snapshotVolumeNameFor(newName);
  await ensureSnapshotVolume(snapshotVolume);

  const runArgs =
    modelType === "terminal"
      ? [
          "run", "-d",
          "-p", `${termPort}:7080`,
          "-v", `${snapshotVolume}:${SNAPSHOT_MOUNT_PATH}`,
          "--name", newName,
          "--hostname", newName,
          cloneImageName,
        ]
      : [
          "run", "-d",
          "--shm-size=256m",
          "-p", `${targetPort}:${VNC_CONTAINER_PORT}`,
          "-p", `${termPort}:7080`,
          "-p", `${audioPort}:${AUDIO_CONTAINER_PORT}`,
          "-v", `${snapshotVolume}:${SNAPSHOT_MOUNT_PATH}`,
          "--name", newName,
          "--hostname", newName,
          cloneImageName,
          "--passwd", password,
        ];

  console.log(`[docker] clone run: docker ${runArgs.join(" ")}`);
  const containerId = await execFilePromise("docker", runArgs);

  return {
    containerId,
    hostname: "localhost",
    port: targetPort,
    termPort,
    audioPort: modelType === "terminal" ? null : audioPort,
    password,
    name: newName,
    type: (modelType as "desktop" | "terminal") ?? "desktop",
    width: 1024,
    height: 768,
    snapshotVolume,
  };
}

/**
 * Inspects a container's Docker state and resumes it: unpauses if paused, starts if stopped/exited,
 * or no-ops with `action: "already_running"` if already running.
 *
 * @param identifier - Container name or short Docker ID to resume.
 * @returns A promise resolving to a {@link ResumeResult} describing the action taken and prior state.
 *
 * @example
 * ```ts
 * const result = await resumeContainer("dev-pc");
 * ```
 */
export async function resumeContainer(
  identifier: string,
): Promise<ResumeResult> {
  const rawState = await dockerRun([
    "inspect",
    "--format",
    "{{.State.Status}}",
    identifier,
  ]);
  const state = rawState.replace(/"/g, "");

  if (state === "running") {
    return {
      action: "already_running",
      message: `Container ${identifier} is already running.`,
      state,
    };
  }

  const subcommand = state === "paused" ? "unpause" : "start";
  console.log(`[docker] container state='${state}', executing: docker ${subcommand} ${identifier}`);
  await dockerRun([subcommand, identifier]);

  const action = state === "paused" ? "unpaused" : "started";
  return {
    action,
    message: `Container ${identifier} resumed successfully (was: ${state}).`,
    state,
  };
}

/**
 * Looks up the host-mapped terminal (`ttyd`, container port `7080/tcp`) TCP port for a container
 * via `docker inspect`.
 *
 * @param identifier - Container name or short Docker ID to inspect.
 * @returns A promise resolving to the integer host port number mapped to `7080/tcp`.
 *
 * @example
 * ```ts
 * const termPort = await getContainerTermPort("dev-pc");
 * ```
 */
export function getContainerTermPort(identifier: string): Promise<number> {
  return dockerRun([
    "inspect",
    "--format",
    '{{(index (index .NetworkSettings.Ports "7080/tcp") 0).HostPort}}',
    identifier,
  ]).then((out) => {
    const port = parseInt(out, 10);
    if (isNaN(port)) throw new Error("Container terminal port is not mapped");
    return port;
  });
}

/**
 * Looks up the host-mapped noVNC (`websockify`, container port `6080/tcp`) TCP port for a container
 * via `docker inspect`.
 *
 * @param identifier - Container name or short Docker ID to inspect.
 * @returns A promise resolving to the integer host port number mapped to `6080/tcp`.
 *
 * @example
 * ```ts
 * const vncPort = await getContainerVncPort("dev-pc");
 * ```
 */
export function getContainerVncPort(identifier: string): Promise<number> {
  return dockerRun([
    "inspect",
    "--format",
    '{{(index (index .NetworkSettings.Ports "6080/tcp") 0).HostPort}}',
    identifier,
  ]).then((out) => {
    const port = parseInt(out, 10);
    if (isNaN(port)) throw new Error("Container VNC port is not mapped");
    return port;
  });
}

/**
 * Looks up the host-mapped audio streaming (container port `5050/tcp`) TCP port for a container
 * via `docker inspect`.
 *
 * @param identifier - Container name or short Docker ID to inspect.
 * @returns A promise resolving to the integer host port number mapped to `5050/tcp`.
 *
 * @example
 * ```ts
 * const audioPort = await getContainerAudioPort("dev-pc");
 * ```
 */
export function getContainerAudioPort(identifier: string): Promise<number> {
  return dockerRun([
    "inspect",
    "--format",
    '{{(index (index .NetworkSettings.Ports "5050/tcp") 0).HostPort}}',
    identifier,
  ]).then((out) => {
    const port = parseInt(out, 10);
    if (isNaN(port)) throw new Error("Container audio port is not mapped");
    return port;
  });
}
