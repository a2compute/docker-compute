/**
 * File operation routes for container file system access.
 * All operations use docker exec / docker cp via the host.
 *
 * Routes (all prefixed with /api/container/:identifier/files):
 *   GET    /list              - list files in a container directory
 *   DELETE /                 - delete a file or directory inside the container
 *   POST   /upload            - write content into the container
 *   GET    /download          - read a file out of the container as base64
 */

import fs from "fs";
import path from "path";
import os from "os";
import { Router, Request, Response } from "express";
import { authenticate, requirePermission } from "../middleware/auth";
import { dockerRun, validateContainerPath } from "../helpers/dockerCli";

// mergeParams exposes :identifier from the parent router mount
const router = Router({ mergeParams: true });
router.use(authenticate);

/** Params inherited from the parent route `/api/container/:identifier/files`. */
interface FileRouteParams {
  identifier: string;
  [key: string]: string;
}

/**
 * `GET /api/container/:identifier/files/list`
 *
 * Lists directory contents inside the container by running `ls -la` via `docker exec`.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:files:read")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Query params: `path` (optional string, default `"/root"`) — absolute container directory path.
 * Response: `200 { success: true, files: string }`, `400 { success: false, error: string }`,
 * or `500 { success: false, error: string }`.
 */
router.get(
  "/list",
  requirePermission("pc:files:read"),
  async (req: Request<FileRouteParams>, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? req.params.identifier;
    const targetPath = validateContainerPath(req.query.path ?? "/root");
    if (!targetPath) {
      res.status(400).json({ success: false, error: "Invalid container path." });
      return;
    }

    try {
      const args = ["exec"];
      if (req.grantedOsUser && req.grantedOsUser !== "root") {
        args.push("--user", req.grantedOsUser);
      }
      args.push(identifier, "ls", "-la", "--", targetPath);
      const stdout = await dockerRun(args);
      res.json({ success: true, files: stdout });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `DELETE /api/container/:identifier/files`
 *
 * Deletes a file or directory inside the container using `rm -rf` via `docker exec`.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:files:write")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Query params: `path` (required string) — absolute container path to remove.
 * Response: `200 { success: true, message: string }`, `400 { success: false, error: string }`,
 * or `500 { success: false, error: string }`.
 */
router.delete(
  "/",
  requirePermission("pc:files:write"),
  async (req: Request<FileRouteParams>, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? req.params.identifier;
    const targetPath = validateContainerPath(req.query.path);

    if (!targetPath) {
      res.status(400).json({ success: false, error: "Valid path is required." });
      return;
    }

    try {
      const args = ["exec"];
      if (req.grantedOsUser && req.grantedOsUser !== "root") {
        args.push("--user", req.grantedOsUser);
      }
      args.push(identifier, "rm", "-rf", "--", targetPath);
      await dockerRun(args);
      res.json({ success: true, message: "File or directory deleted successfully." });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/** Body expected by the upload endpoint. */
interface UploadBody {
  path: string;
  content: string;
  encoding?: BufferEncoding;
}

/**
 * `POST /api/container/:identifier/files/upload`
 *
 * Writes decoded content to a temporary host file and copies it into the container
 * via `docker cp`, then cleans up the temporary file.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:files:write")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ path: string, content: string, encoding?: BufferEncoding }` (default encoding: `"utf-8"`).
 * Response: `200 { success: true, message: string }`, `400 { success: false, error: string }`,
 * or `500 { success: false, error: string }`.
 */
router.post(
  "/upload",
  requirePermission("pc:files:write"),
  async (req: Request<FileRouteParams>, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? req.params.identifier;
    const { path: rawTargetPath, content, encoding } = req.body as UploadBody;
    const targetPath = validateContainerPath(rawTargetPath);

    if (!targetPath || content === undefined) {
      res.status(400).json({ success: false, error: "Valid path and content are required." });
      return;
    }

    const buffer = Buffer.from(content, encoding ?? "utf-8");
    const tempName = `a2compute_upload_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const tempPath = path.join(os.tmpdir(), tempName);

    try {
      await fs.promises.writeFile(tempPath, buffer);
      await dockerRun(["cp", tempPath, `${identifier}:${targetPath}`]);
      res.json({ success: true, message: "File uploaded successfully." });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: `Upload error: ${(err as Error).message}`,
      });
    } finally {
      fs.promises.unlink(tempPath).catch(() => {});
    }
  },
);

/**
 * `GET /api/container/:identifier/files/download`
 *
 * Copies a file out of the container via `docker cp` to a temporary host file,
 * reads its contents as base64, and removes the temporary file.
 *
 * Auth: router-level `authenticate`, `requirePermission("pc:files:read")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Query params: `path` (required string) — absolute container file path to download.
 * Response: `200 { success: true, content: string, encoding: "base64", filename: string }`,
 * `400 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.get(
  "/download",
  requirePermission("pc:files:read"),
  async (req: Request<FileRouteParams>, res: Response): Promise<void> => {
    const identifier = req.resolvedContainerName ?? req.params.identifier;
    const targetPath = validateContainerPath(req.query.path);

    if (!targetPath) {
      res.status(400).json({ success: false, error: "Valid path is required." });
      return;
    }

    const tempName = `a2compute_download_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const tempPath = path.join(os.tmpdir(), tempName);

    try {
      await dockerRun(["cp", `${identifier}:${targetPath}`, tempPath]);
      const data = await fs.promises.readFile(tempPath);
      res.json({
        success: true,
        content: data.toString("base64"),
        encoding: "base64",
        filename: path.basename(targetPath),
      });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: `Download error: ${(err as Error).message}`,
      });
    } finally {
      fs.promises.unlink(tempPath).catch(() => {});
    }
  },
);

export default router;
