/**
 * Port utility helpers.
 * Handles port arithmetic, port availability scanning, and HTTP readiness probes.
 * All functions are stateless — safe to call concurrently.
 */

import http from "http";
import { dockerRun } from "./dockerCli";
import {
  VNC_CONTAINER_PORT,
  TERM_CONTAINER_PORT,
  AUDIO_CONTAINER_PORT,
  HTTP_PROBE_TIMEOUT_MS,
  LOCALHOST,
} from "../config";

/**
 * Maps a VNC host port to its corresponding terminal (`ttyd`) host port using the fixed offset
 * `TERM_CONTAINER_PORT + Math.max(0, vncPort - VNC_CONTAINER_PORT)`.
 *
 * @param vncPort - Host VNC port bound to container port 6080.
 * @returns Corresponding host TCP port for the container's terminal service.
 *
 * @example
 * ```ts
 * const termPort = termPortFor(6081); // 7081
 * ```
 */
export function termPortFor(vncPort: number): number {
  return TERM_CONTAINER_PORT + Math.max(0, vncPort - VNC_CONTAINER_PORT);
}

/**
 * Maps a VNC host port to its corresponding WebSocket audio host port using the fixed offset
 * `AUDIO_CONTAINER_PORT + Math.max(0, vncPort - VNC_CONTAINER_PORT)`.
 *
 * @param vncPort - Host VNC port bound to container port 6080.
 * @returns Corresponding host TCP port for the container's audio streaming service.
 *
 * @example
 * ```ts
 * const audioPort = audioPortFor(6081); // 5051
 * ```
 */
export function audioPortFor(vncPort: number): number {
  return AUDIO_CONTAINER_PORT + Math.max(0, vncPort - VNC_CONTAINER_PORT);
}

/**
 * Queries Docker for all VNC host ports currently bound by any container (running or stopped)
 * by parsing `0.0.0.0:<port>->6080/tcp` entries from `docker ps -a`.
 *
 * @returns A promise resolving to a set of integer VNC host ports currently in use (or an empty set if Docker is unavailable).
 *
 * @example
 * ```ts
 * const used = await getUsedVncPorts();
 * ```
 */
export async function getUsedVncPorts(): Promise<Set<number>> {
  const usedPorts = new Set<number>();
  try {
    const stdout = await dockerRun(["ps", "-a", "--format", "{{.Ports}}"]);
    if (stdout) {
      const matches = stdout.match(/0\.0\.0\.0:(\d+)->6080\/tcp/g) ?? [];
      for (const m of matches) {
        const match = m.match(/0\.0\.0\.0:(\d+)->6080\/tcp/);
        if (match?.[1]) usedPorts.add(parseInt(match[1], 10));
      }
    }
  } catch {
    // Docker unavailable — return empty set
  }
  return usedPorts;
}

/**
 * Performs an HTTP GET readiness probe against `http://127.0.0.1:<port>/`.
 *
 * @param port - Localhost TCP port to probe.
 * @param timeoutMs - Maximum milliseconds to wait before aborting the probe. Defaults to {@link HTTP_PROBE_TIMEOUT_MS}.
 * @returns A promise resolving to `true` if any HTTP response is received, or `false` on connection error or timeout.
 *
 * @example
 * ```ts
 * const ready = await checkHttpPortReady(6080, 1000);
 * ```
 */
export function checkHttpPortReady(
  port: number,
  timeoutMs: number = HTTP_PROBE_TIMEOUT_MS,
): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(
      `http://${LOCALHOST}:${port}/`,
      { timeout: timeoutMs },
      (res) => {
        res.resume();
        resolve(true);
      },
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}
