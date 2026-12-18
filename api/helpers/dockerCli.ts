/**
 * Safe, shell-free Docker CLI execution utilities.
 *
 * All functions invoke `docker` directly via `execFile` or `spawn` with explicit
 * argument arrays so untrusted or dynamic values (container identifiers, file
 * paths, inline code) can never trigger host shell interpolation or command
 * injection.
 */

import { execFile, spawn } from "child_process";

const DEFAULT_MAX_BUFFER = 10 * 1024 * 1024; // 10 MiB

export interface SpawnResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * Executes an executable directly via `child_process.execFile` without spawning a host shell.
 *
 * @param file - Executable name or absolute path to invoke (e.g., `"docker"`).
 * @param args - Explicit argument vector passed directly to the executable.
 * @param options - Optional execution limits including `maxBuffer` (bytes) and `timeoutMs` (milliseconds).
 * @returns A promise resolving to trimmed `stdout` on exit code 0, or rejecting with `stderr`/error details.
 *
 * @example
 * ```ts
 * const version = await execFilePromise("docker", ["--version"]);
 * ```
 */
export function execFilePromise(
  file: string,
  args: string[],
  options: { maxBuffer?: number; timeoutMs?: number } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      {
        maxBuffer: options.maxBuffer ?? DEFAULT_MAX_BUFFER,
        timeout: options.timeoutMs,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (err) reject(new Error(stderr.trim() || err.message));
        else resolve(stdout.trim());
      },
    );
  });
}

/**
 * Invokes `docker <...args>` without shell interpolation via {@link execFilePromise}.
 *
 * @param args - Argument list passed to the `docker` CLI binary.
 * @param options - Optional execution limits including `maxBuffer` and `timeoutMs`.
 * @returns A promise resolving to trimmed `stdout` on success, or rejecting with an `Error` on non-zero exit.
 *
 * @example
 * ```ts
 * const names = await dockerRun(["ps", "--format", "{{.Names}}"]);
 * ```
 */
export function dockerRun(
  args: string[],
  options: { maxBuffer?: number; timeoutMs?: number } = {},
): Promise<string> {
  return execFilePromise("docker", args, options);
}

/**
 * Spawns the `docker` CLI with explicit arguments and optional `stdin` input, capturing
 * stdout, stderr, and exit code without rejecting on non-zero exit codes.
 *
 * @param args - Argument list passed to `docker`.
 * @param stdinData - Optional UTF-8 string written to the child process `stdin` before closing it.
 * @returns A promise resolving to a {@link SpawnResult} containing trimmed `stdout`, trimmed `stderr`, and `exitCode`.
 *
 * @example
 * ```ts
 * const result = await spawnDocker(["exec", "-i", "dev-pc", "bash"], "echo hello\n");
 * ```
 */
export function spawnDocker(
  args: string[],
  stdinData?: string,
): Promise<SpawnResult> {
  return new Promise((resolve, reject) => {
    const proc = spawn("docker", args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (c: Buffer) => {
      stdout += c.toString();
    });
    proc.stderr.on("data", (c: Buffer) => {
      stderr += c.toString();
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      resolve({
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        exitCode: code ?? 0,
      });
    });
    if (stdinData !== undefined) {
      proc.stdin.write(stdinData);
    }
    proc.stdin.end();
  });
}

/**
 * Validates and trims a container filesystem path before passing it to `docker exec` or `docker cp`.
 * Rejects non-strings, empty strings, paths longer than 4096 characters, and NUL/CR/LF control characters.
 *
 * @param rawPath - Untrusted path candidate supplied by a caller or HTTP request.
 * @returns The validated trimmed container path string, or `null` if invalid.
 *
 * @example
 * ```ts
 * const safePath = validateContainerPath(req.body.path);
 * if (!safePath) throw new Error("Invalid path");
 * ```
 */
export function validateContainerPath(rawPath: unknown): string | null {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 4096) return null;
  if (/[\0\r\n]/.test(trimmed)) return null;
  return trimmed;
}
