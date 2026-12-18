/**
 * Image upload utilities for decoding base64 data URLs, persisting files
 * under `api/uploads/<subDir>/`, and safely deleting replaced uploads.
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { UPLOADS_DIR } from "../paths";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/**
 * Constructs an `Error` instance annotated with an HTTP status code property.
 *
 * @param message - Human-readable error message.
 * @param status - HTTP status code (e.g., `400` or `413`).
 * @returns An `Error` object with a `status` property attached.
 */
function httpError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

/**
 * Builds a filesystem-safe avatar base filename in the format
 * `<username>-<YYYYMMDDHHmmss>-<4-digit-integer>` (without file extension).
 *
 * @param username - Account username or display handle to sanitize into the filename prefix.
 * @param uid - Optional fallback numeric user ID used when `username` sanitizes to empty.
 * @returns A unique filesystem-safe base filename without extension.
 *
 * @example
 * ```ts
 * const baseName = buildAvatarFilename("alice", 1); // "alice-20261218201500-4821"
 * ```
 */
export function buildAvatarFilename(username: string, uid?: number): string {
  const safeUser =
    String(username || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_")
      .replace(/^_+|_+$/g, "") || `user_${uid ?? "0"}`;
  const dt = new Date()
    .toISOString()
    .replace(/[-:T]/g, "")
    .slice(0, 14); // YYYYMMDDHHmmss
  const randInt = crypto.randomInt(1000, 10000);
  return `${safeUser}-${dt}-${randInt}`;
}

/**
 * Decodes a base64 image data URL, validates its MIME type and 5 MB size limit, and writes
 * the image file under `api/uploads/<subDir>/<filename>.<ext>`.
 *
 * @param base64DataUrl - Base64-encoded `data:image/...;base64,...` string.
 * @param subDir - Subdirectory inside `api/uploads/` where the file will be saved. Defaults to `"avatar"`.
 * @param filename - Base filename (without extension) to sanitize and save under. Defaults to `"image"`.
 * @returns An object containing the saved `filename`, HTTP `publicPath`, and absolute `filePath`.
 *
 * @example
 * ```ts
 * const saved = saveBase64Image(dataUrl, "avatar", buildAvatarFilename("alice", 1));
 * ```
 */
export function saveBase64Image(
  base64DataUrl: string,
  subDir = "avatar",
  filename = "image",
): { filename: string; publicPath: string; filePath: string } {
  const matches = String(base64DataUrl || "").match(
    /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i,
  );
  if (!matches) {
    throw httpError("Invalid image payload. Expected a base64 image data URL.", 400);
  }

  const mimeType = matches[1]!.toLowerCase();
  const base64Data = matches[2]!;
  const ext = MIME_TO_EXT[mimeType];
  if (!ext) {
    throw httpError(
      "Unsupported image format. Please upload a JPG, PNG, WebP, or GIF image.",
      400,
    );
  }

  const buffer = Buffer.from(base64Data, "base64");
  if (buffer.length === 0) {
    throw httpError("Uploaded image file is empty.", 400);
  }
  if (buffer.length > MAX_AVATAR_BYTES) {
    throw httpError("Image exceeds the 5 MB size limit.", 413);
  }

  const safeBase = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, "_");
  const safeFilename = `${safeBase}.${ext}`;

  const uploadDir = path.join(UPLOADS_DIR, subDir);
  fs.mkdirSync(uploadDir, { recursive: true });

  const filePath = path.join(uploadDir, safeFilename);
  fs.writeFileSync(filePath, buffer);

  return {
    filename: safeFilename,
    publicPath: `/uploads/${subDir}/${safeFilename}`,
    filePath,
  };
}

/**
 * Safely deletes a previously uploaded file inside `api/uploads/<subDir>/`.
 * Accepts either a bare filename or a `/uploads/<subDir>/...` path and ignores external URLs,
 * data URLs, the default avatar, missing files, and path-traversal attempts.
 *
 * @param existingValue - Existing stored filename or path value to remove, if local.
 * @param subDir - Subdirectory under `api/uploads/` restricting deletion scope. Defaults to `"avatar"`.
 * @returns Nothing.
 *
 * @example
 * ```ts
 * deleteUploadedFile(user.avatarUrl, "avatar");
 * ```
 */
export function deleteUploadedFile(
  existingValue: string | null | undefined,
  subDir = "avatar",
): void {
  if (!existingValue || typeof existingValue !== "string") return;
  const trimmed = existingValue.trim();
  if (
    !trimmed ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://")
  ) {
    return;
  }

  const baseName = path.basename(trimmed);
  if (!baseName || baseName === "user_avatar.png") return;

  const targetDir = path.resolve(UPLOADS_DIR, subDir);
  const fullPath = path.resolve(targetDir, baseName);
  if (!fullPath.startsWith(targetDir + path.sep)) return;

  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Ignore cleanup errors (e.g. file already removed)
  }
}

/**
 * Updates an avatar or icon upload: saves a new base64 image, deletes the replaced local file,
 * or clears the existing file when `newImage` is `null` or empty.
 *
 * @param opts - Options containing `existingImageUrl`, `newImage`, optional `folder`, and target base `filename`.
 * @returns The newly saved filename, the unchanged `existingImageUrl`, or `null` if cleared.
 *
 * @example
 * ```ts
 * const avatar = saveAvatarImage({
 *   existingImageUrl: user.avatarUrl,
 *   newImage: req.body.avatarUrl,
 *   filename: buildAvatarFilename(user.username, user.id),
 * });
 * ```
 */
export function saveAvatarImage(opts: {
  existingImageUrl?: string | null;
  newImage?: string | null;
  folder?: string;
  filename: string;
}): string | null {
  const folder = opts.folder ?? "avatar";
  const existing = opts.existingImageUrl ?? null;

  if (opts.newImage === null || opts.newImage === "") {
    if (existing) deleteUploadedFile(existing, folder);
    return null;
  }

  if (
    opts.newImage &&
    typeof opts.newImage === "string" &&
    opts.newImage.startsWith("data:image/")
  ) {
    const saved = saveBase64Image(opts.newImage, folder, opts.filename);
    if (existing && existing !== saved.filename) {
      deleteUploadedFile(existing, folder);
    }
    return saved.filename;
  }

  return existing;
}
