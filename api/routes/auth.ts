/**
 * User Account, Login, Profile, and Public API Key routes.
 *
 * Public endpoints:
 *   GET    /api/auth/status
 *   POST   /api/auth/register
 *   POST   /api/auth/login
 *
 * Authenticated endpoints:
 *   POST   /api/auth/logout
 *   GET    /api/auth/profile
 *   PATCH  /api/auth/profile
 *   POST   /api/user/update-avatar
 *   POST   /api/auth/change-password
 *   GET    /api/auth/api-keys
 *   POST   /api/auth/api-keys
 *   GET    /api/auth/api-keys/:id/secret
 *   DELETE /api/auth/api-keys/:id
 *   POST   /api/auth/sso/start
 *   GET    /api/auth/sso/poll/:requestId
 *   GET    /api/auth/sso/request/:requestId
 *   POST   /api/auth/sso/request/:requestId/approve
 *   POST   /api/auth/sso/request/:requestId/deny
 *   GET    /api/auth/sso/sessions
 *   DELETE /api/auth/sso/sessions/:id
 */

import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { Router, Request, Response, NextFunction } from "express";
import { SessionCredential, SsoAuthRequest, UserAccount } from "../db/models";
import { authenticate, requireAccountHolder } from "../middleware/auth";
import {
  changeUserPassword,
  createUserApiKey,
  getUserApiKeySecret,
  getUserProfile,
  listUserApiKeys,
  loginAccount,
  logoutSession,
  registerAccount,
  revokeUserApiKey,
  serializeUser,
  updateUserAvatar,
  updateUserProfile,
} from "../helpers/accountService";
import {
  extractTokenFromRequest,
  generateSessionToken,
  isAuthEnforced,
  sha256Hex,
} from "../helpers/iamService";

const router = Router();

// Simple sliding-window in-memory rate limiter for auth mutations
const authRateMap = new Map<string, { count: number; resetAt: number }>();

/**
 * Express middleware enforcing an in-memory per-IP sliding-window rate limit
 * (40 requests per minute) on sensitive authentication endpoints.
 *
 * @param req - Incoming Express request object (uses `req.ip` as the bucket key).
 * @param res - Express response object used to return `429` when the limit is exceeded.
 * @param next - Express continuation callback invoked when the request is allowed.
 * @returns Nothing; either calls `next()` or writes a `429` JSON error response.
 */
function rateLimitAuth(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || "local";
  const now = Date.now();
  const bucket = authRateMap.get(key);
  if (!bucket || bucket.resetAt <= now) {
    authRateMap.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (bucket.count >= 40) {
    res.status(429).json({
      success: false,
      error: "Too many authentication attempts. Please wait a minute and retry.",
    });
    return;
  }
  bucket.count++;
  next();
}

/**
 * Sends a standardized JSON error response for authentication route failures.
 *
 * @param res - Express response object used to write the JSON error payload.
 * @param err - Caught error value, optionally carrying an HTTP `status` code.
 * @returns Nothing; writes `{ success: false, error }` to `res`.
 */
function sendErr(res: Response, err: unknown): void {
  const e = err as Error & { status?: number };
  res.status(e.status ?? 500).json({
    success: false,
    error: e.message || "Authentication operation failed.",
  });
}

// --- Public Auth Status, Register & Login ---

/**
 * `GET /api/auth/status`
 *
 * Reports whether any user accounts exist in the database, whether authentication
 * is currently enforced, and whether open registration is enabled.
 *
 * Auth: none (public).
 * Response: `200 { success: true, accountsExist: boolean, authRequired: boolean, registrationOpen: boolean }`
 * or error JSON via `sendErr`.
 */
router.get("/auth/status", async (_req: Request, res: Response): Promise<void> => {
  try {
    const accountCount = await UserAccount.count();
    const bootstrapMode = process.env.A2COMPUTE_AUTH_MODE === "bootstrap";
    res.json({
      success: true,
      accountsExist: accountCount > 0,
      authRequired: isAuthEnforced() || accountCount > 0 || !bootstrapMode,
      registrationOpen: true,
    });
  } catch (err) {
    sendErr(res, err);
  }
});

/**
 * `POST /api/auth/register`
 *
 * Registers a new isolated user account, provisions its default personal workspace
 * and principal, and returns an initial session token.
 *
 * Auth: none (public, protected by `rateLimitAuth`).
 * Body: `{ username: string, email: string, password: string, displayName?: string }`.
 * Response: `201 { success: true, ...result }` (created user, principal, session token, workspace)
 * or error JSON via `sendErr` (`400`, `409`, `429`).
 */
router.post(
  "/auth/register",
  rateLimitAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { username, email, password, displayName } = (req.body ?? {}) as {
        username?: string;
        email?: string;
        password?: string;
        displayName?: string;
      };
      const result = await registerAccount({
        username: username ?? "",
        email: email ?? "",
        password: password ?? "",
        displayName,
      });
      res.status(201).json({
        success: true,
        ...result,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/auth/login`
 *
 * Authenticates a user by username or email and password, returning a fresh
 * session token and serialized account details.
 *
 * Auth: none (public, protected by `rateLimitAuth`).
 * Body: `{ identifier?: string, username?: string, email?: string, password: string }`.
 * Response: `200 { success: true, ...result }` (session token and user profile)
 * or error JSON via `sendErr` (`401`, `403`, `429`).
 */
router.post(
  "/auth/login",
  rateLimitAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { identifier, username, email, password } = (req.body ?? {}) as {
        identifier?: string;
        username?: string;
        email?: string;
        password?: string;
      };
      const result = await loginAccount({
        identifier: identifier ?? username ?? email ?? "",
        password: password ?? "",
      });
      res.json({
        success: true,
        ...result,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/auth/logout`
 *
 * Revokes the caller's active session token if one is provided in the request headers
 * or query string. Succeeds idempotently even if no token is present.
 *
 * Auth: optional bearer/session token extracted via `extractTokenFromRequest`.
 * Response: `200 { success: true, message: "Signed out." }` or error JSON via `sendErr`.
 */
router.post("/auth/logout", async (req: Request, res: Response): Promise<void> => {
  try {
    const token = extractTokenFromRequest(req);
    if (token) await logoutSession(token);
    res.json({ success: true, message: "Signed out." });
  } catch (err) {
    sendErr(res, err);
  }
});

// --- Profile & Password Management ---

/**
 * `GET /api/auth/profile`
 *
 * Returns the authenticated account holder's profile record.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Response: `200 { success: true, user: SerializedUser }` or error JSON via `sendErr`.
 */
router.get(
  "/auth/profile",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = await getUserProfile(req.principal!.uid!);
      res.json({ success: true, user });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/user/update-avatar`
 *
 * Saves a base64-encoded profile avatar image to `api/uploads/avatar/<username>-<datetime>-<int>.<ext>`
 * (or deletes the existing avatar when `img` is `null`/empty) and updates `UserAccount.avatarUrl`.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Body: `{ img?: string | null }` (data URL / base64 image string, or `null` to clear).
 * Response: `200 { success: true, user: SerializedUser, avatarUrl: string | null, avatarPath: string | null }`
 * or error JSON via `sendErr`.
 */
router.post(
  "/user/update-avatar",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { img } = (req.body ?? {}) as { img?: string | null };
      const user = await updateUserAvatar(req.principal!.uid!, img ?? null);
      res.json({
        success: true,
        user,
        avatarUrl: user.avatarUrl,
        avatarPath: user.avatarUrl ? `/uploads/avatar/${user.avatarUrl}` : null,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `PATCH /api/auth/profile`
 *
 * Updates mutable profile fields (`displayName`, `email`, `bio`, `avatarUrl`) for
 * the currently authenticated user account.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Body: `{ displayName?: string, email?: string, bio?: string | null, avatarUrl?: string | null }`.
 * Response: `200 { success: true, user: SerializedUser }` or error JSON via `sendErr`.
 */
router.patch(
  "/auth/profile",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { displayName, email, bio, avatarUrl } = (req.body ?? {}) as {
        displayName?: string;
        email?: string;
        bio?: string | null;
        avatarUrl?: string | null;
      };
      const user = await updateUserProfile(req.principal!.uid!, {
        displayName,
        email,
        bio,
        avatarUrl,
      });
      res.json({ success: true, user });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/auth/change-password`
 *
 * Verifies the caller's current password, updates the account password hash, and
 * revokes other active sessions while preserving the caller's current session token.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Body: `{ currentPassword: string, newPassword: string }`.
 * Response: `200 { success: true, message: "Password updated successfully." }`
 * or error JSON via `sendErr`.
 */
router.post(
  "/auth/change-password",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { currentPassword, newPassword } = (req.body ?? {}) as {
        currentPassword?: string;
        newPassword?: string;
      };
      const currentToken = extractTokenFromRequest(req);
      await changeUserPassword(req.principal!.uid!, {
        currentPassword: currentPassword ?? "",
        newPassword: newPassword ?? "",
        keepSessionToken: currentToken,
      });
      res.json({ success: true, message: "Password updated successfully." });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

// --- User API Keys (for a2compute CLI & programmatic access) ---

/**
 * `GET /api/auth/api-keys`
 *
 * Lists all API keys belonging to the authenticated user account without exposing
 * plaintext secrets or key hashes.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Response: `200 { success: true, apiKeys: ApiKeySummary[] }` or error JSON via `sendErr`.
 */
router.get(
  "/auth/api-keys",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const apiKeys = await listUserApiKeys(req.principal!.uid!);
      res.json({ success: true, apiKeys });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/auth/api-keys`
 *
 * Generates a new user API key (`a2c_pk_...`) for CLI or programmatic access and
 * returns the plaintext key along with its metadata.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Body: `{ name?: string, expiresInDays?: number | null, scopes?: string[] }` (default name: `"CLI Key"`).
 * Response: `201 { success: true, ...result }` (key metadata and raw key)
 * or error JSON via `sendErr`.
 */
router.post(
  "/auth/api-keys",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { name, expiresInDays, scopes } = (req.body ?? {}) as {
        name?: string;
        expiresInDays?: number | null;
        scopes?: string[];
      };
      const result = await createUserApiKey({
        uid: req.principal!.uid!,
        principalId: req.principal!.id,
        name: name ?? "CLI Key",
        expiresInDays,
        scopes,
      });
      res.status(201).json({
        success: true,
        ...result,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `GET /api/auth/api-keys/:id/secret`
 *
 * Decrypts and returns the raw plaintext secret for an active API key owned by
 * the authenticated user.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Path params: `id` — API key UUID.
 * Response: `200 { success: true, rawKey: string }` or error JSON via `sendErr`.
 */
router.get(
  "/auth/api-keys/:id/secret",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const rawKey = await getUserApiKeySecret(
        req.principal!.uid!,
        String(req.params["id"]),
      );
      res.json({ success: true, rawKey });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `DELETE /api/auth/api-keys/:id`
 *
 * Revokes an API key owned by the authenticated user account.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Path params: `id` — API key UUID.
 * Response: `200 { success: true, message: "API key revoked." }` or error JSON via `sendErr`.
 */
router.delete(
  "/auth/api-keys/:id",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      await revokeUserApiKey(req.principal!.uid!, String(req.params["id"]));
      res.json({ success: true, message: "API key revoked." });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

// --- CLI Browser Single Sign-On (SSO) ---

const SSO_REQUEST_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SSO_SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 1 year (long-lived token)
const USER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Generates a human-readable 8-character CLI SSO verification code formatted
 * as `XXXX-XXXX` using an unambiguous uppercase alphanumeric alphabet.
 *
 * @returns An 8-character hyphen-separated verification code (for example, `"K7M2-P9Q4"`).
 * @example
 * ```ts
 * const code = generateSsoUserCode(); // e.g. "ABCD-2345"
 * ```
 */
function generateSsoUserCode(): string {
  const bytes = crypto.randomBytes(8);
  let raw = "";
  for (let i = 0; i < 8; i++) {
    raw += USER_CODE_ALPHABET[bytes[i]! % USER_CODE_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/**
 * Normalizes a client-reported platform/device string or HTTP `User-Agent` header
 * into a concise canonical device label (`"macOS"`, `"Windows"`, `"Linux"`, `"iOS"`,
 * `"Android"`, `"Mobile"`, `"Other"`, or a truncated custom value).
 *
 * @param raw - Optional explicit device or OS identifier provided in the request body.
 * @param userAgent - Optional HTTP `User-Agent` header used as a fallback when `raw` is empty.
 * @returns Normalized human-readable device type label.
 * @example
 * ```ts
 * normalizeDeviceType("win32"); // "Windows"
 * normalizeDeviceType(undefined, "Mozilla/5.0 (Macintosh; Intel Mac OS X)"); // "macOS"
 * ```
 */
function normalizeDeviceType(raw?: unknown, userAgent?: string): string {
  const value = String(raw ?? "").trim().toLowerCase();
  if (value) {
    if (value === "darwin" || value === "macos" || value === "mac" || value.includes("osx") || value.includes("mac os")) return "macOS";
    if (value === "win32" || value === "win64" || value.includes("windows")) return "Windows";
    if (value === "linux" || value.includes("ubuntu") || value.includes("debian") || value.includes("fedora") || value.includes("bsd")) return "Linux";
    if (value === "ios" || value.includes("iphone") || value.includes("ipad")) return "iOS";
    if (value === "android") return "Android";
    if (value.includes("mobile") || value.includes("phone")) return "Mobile";
    return value.slice(0, 32);
  }
  const ua = String(userAgent ?? "").toLowerCase();
  if (ua.includes("iphone") || ua.includes("ipad")) return "iOS";
  if (ua.includes("android")) return "Android";
  if (ua.includes("mobile")) return "Mobile";
  if (ua.includes("windows")) return "Windows";
  if (ua.includes("mac os") || ua.includes("macintosh")) return "macOS";
  if (ua.includes("linux")) return "Linux";
  return "Other";
}

/**
 * Validates and normalizes an HTTP(S) base URL without appending any port or modifying its path.
 *
 * @param value - Candidate URL string from request payload, env var, or config file.
 * @returns Normalized HTTP(S) URL with trailing slashes removed, or `null` if invalid/empty.
 */
function normalizeHttpUrl(value: unknown): string | null {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return trimmed.replace(/\/+$/, "");
    }
  } catch {
    // Ignore malformed URLs
  }
  return null;
}

/**
 * Reads `uiUrl` from `~/.a2compute/config.json` on the host running the API, if configured.
 *
 * @returns Normalized configured UI URL, or `null` when unset or unreadable.
 */
function readServerConfiguredUiUrl(): string | null {
  try {
    const cfgPath = path.join(os.homedir(), ".a2compute", "config.json");
    const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as {
      uiUrl?: unknown;
    };
    return normalizeHttpUrl(parsed.uiUrl);
  } catch {
    return null;
  }
}

/**
 * Resolves the web UI base URL used to build browser SSO verification links,
 * checking `requestedUiUrl`, `A2COMPUTE_UI_URL`, server `~/.a2compute/config.json` (`uiUrl`),
 * the `Origin` header, and finally falling back to `http://localhost:3737`.
 * Never appends `:3737` to an explicitly configured URL.
 *
 * @param req - Incoming Express request object used for fallback `Origin` header.
 * @param requestedUiUrl - Optional UI URL supplied by the CLI client initiating SSO.
 * @returns Base UI URL string without a trailing slash.
 */
function resolveSsoUiOrigin(req: Request, requestedUiUrl?: unknown): string {
  return (
    normalizeHttpUrl(requestedUiUrl) ??
    normalizeHttpUrl(process.env.A2COMPUTE_UI_URL) ??
    readServerConfiguredUiUrl() ??
    normalizeHttpUrl(req.headers.origin) ??
    "http://localhost:3737"
  );
}

/**
 * Compares a stored SHA-256 hex digest against the SHA-256 hash of a candidate
 * raw secret using constant-time buffer comparison (`crypto.timingSafeEqual`).
 *
 * @param expectedHex - Expected lowercase hex-encoded SHA-256 digest stored in the database.
 * @param candidateRaw - Untrusted raw secret supplied by the caller to verify.
 * @returns `true` if `candidateRaw` is non-empty and its SHA-256 digest matches `expectedHex`; otherwise `false`.
 */
function safeHashMatch(expectedHex: string, candidateRaw: string): boolean {
  if (!candidateRaw) return false;
  const candidateHex = sha256Hex(candidateRaw);
  const a = Buffer.from(expectedHex, "utf8");
  const b = Buffer.from(candidateHex, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * `POST /api/auth/sso/start`
 *
 * Initiates a CLI browser Single Sign-On (SSO) authorization request valid for
 * 10 minutes and returns the verification URL, human-readable user code, and
 * one-time poll secret.
 *
 * Auth: none (public, protected by `rateLimitAuth`).
 * Body: `{ name?: string, deviceType?: string, uiUrl?: string }`.
 * Response: `201 { success: true, requestId: string, pollSecret: string, userCode: string, verifyUrl: string, sessionName: string, deviceType: string, expiresAt: string }`
 * or error JSON via `sendErr`.
 */
router.post(
  "/auth/sso/start",
  rateLimitAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { name, deviceType, uiUrl } = (req.body ?? {}) as {
        name?: string;
        deviceType?: string;
        uiUrl?: string;
      };
      const normalizedDevice = normalizeDeviceType(deviceType, String(req.headers["user-agent"] ?? ""));
      const sessionName =
        String(name ?? "").trim().slice(0, 80) || `${normalizedDevice} CLI`;
      const pollSecret = crypto.randomBytes(24).toString("hex");
      const userCode = generateSsoUserCode();
      const expiresAt = new Date(Date.now() + SSO_REQUEST_TTL_MS);

      const record = await SsoAuthRequest.create({
        pollSecretHash: sha256Hex(pollSecret),
        userCode,
        sessionName,
        deviceType: normalizedDevice,
        status: "pending",
        expiresAt,
      });

      const uiOrigin = resolveSsoUiOrigin(req, uiUrl);
      const verifyUrl = `${uiOrigin}/sso/approve?code=${encodeURIComponent(record.id)}`;

      res.status(201).json({
        success: true,
        requestId: record.id,
        pollSecret,
        userCode: record.userCode,
        verifyUrl,
        sessionName: record.sessionName,
        deviceType: record.deviceType,
        expiresAt: record.expiresAt.toISOString(),
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `GET /api/auth/sso/poll/:requestId`
 *
 * Polled by the CLI while awaiting browser approval. Once approved, delivers the
 * newly minted long-lived session token exactly once and immediately marks the
 * request `"consumed"` while clearing `issuedToken`.
 *
 * Auth: poll secret supplied via `x-sso-poll-secret` header or `?secret=` query parameter.
 * Path params: `requestId` — SSO request UUID.
 * Query params: `secret` (optional when `x-sso-poll-secret` header is sent).
 * Response:
 * - `200 { success: true, status: "pending", expiresAt: string }`
 * - `200 { success: true, status: "approved", token: string, sessionId: string, sessionName: string, deviceType: string, expiresAt: string | null, user: SerializedUser | null }`
 * - `200 { success: true, status: "denied" | "expired" | "consumed" }`
 * - `404 { success: false, error: string }` if request ID or poll secret is invalid.
 */
router.get("/auth/sso/poll/:requestId", async (req: Request, res: Response): Promise<void> => {
  try {
    const requestId = String(req.params["requestId"] ?? "").trim();
    const secret = String(
      req.headers["x-sso-poll-secret"] ?? req.query["secret"] ?? "",
    ).trim();

    const record = await SsoAuthRequest.findByPk(requestId);
    if (!record || !safeHashMatch(record.pollSecretHash, secret)) {
      res.status(404).json({
        success: false,
        error: "SSO request not found or invalid poll secret.",
      });
      return;
    }

    if (record.status === "pending" && record.expiresAt.getTime() <= Date.now()) {
      await record.update({ status: "expired" });
      res.json({ success: true, status: "expired" });
      return;
    }

    if (record.status === "pending") {
      res.json({
        success: true,
        status: "pending",
        expiresAt: record.expiresAt.toISOString(),
      });
      return;
    }

    if (record.status === "denied") {
      res.json({ success: true, status: "denied" });
      return;
    }

    if (record.status === "expired") {
      res.json({ success: true, status: "expired" });
      return;
    }

    if (record.status === "approved" && record.issuedToken) {
      const token = record.issuedToken;
      await record.update({ status: "consumed", issuedToken: null });

      const [account, session] = await Promise.all([
        record.approvedByUid ? UserAccount.findByPk(record.approvedByUid) : Promise.resolve(null),
        record.sessionId ? SessionCredential.findByPk(record.sessionId) : Promise.resolve(null),
      ]);

      res.json({
        success: true,
        status: "approved",
        token,
        sessionId: record.sessionId,
        sessionName: record.sessionName,
        deviceType: record.deviceType,
        expiresAt: session?.expiresAt ? session.expiresAt.toISOString() : null,
        user: account ? serializeUser(account) : null,
      });
      return;
    }

    res.json({ success: true, status: "consumed" });
  } catch (err) {
    sendErr(res, err);
  }
});

/**
 * `GET /api/auth/sso/request/:requestId`
 *
 * Returns non-sensitive SSO request metadata (`userCode`, `sessionName`, `deviceType`,
 * `status`, `expiresAt`) for display on the browser approval screen.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Path params: `requestId` — SSO request UUID.
 * Response: `200 { success: true, request: { id, userCode, sessionName, deviceType, status, expiresAt, createdAt } }`,
 * `404 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.get(
  "/auth/sso/request/:requestId",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const requestId = String(req.params["requestId"] ?? "").trim();
      const record = await SsoAuthRequest.findByPk(requestId);
      if (!record) {
        res.status(404).json({ success: false, error: "SSO authorization request not found." });
        return;
      }

      if (record.status === "pending" && record.expiresAt.getTime() <= Date.now()) {
        await record.update({ status: "expired" });
      }

      res.json({
        success: true,
        request: {
          id: record.id,
          userCode: record.userCode,
          sessionName: record.sessionName,
          deviceType: record.deviceType,
          status: record.status,
          expiresAt: record.expiresAt.toISOString(),
          createdAt: record.createdAt.toISOString(),
        },
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/auth/sso/request/:requestId/approve`
 *
 * Approves a pending CLI SSO request on behalf of the signed-in account holder
 * and mints a 1-year `SessionCredential` for the polling CLI to retrieve.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Path params: `requestId` — SSO request UUID.
 * Body: `{ name?: string }` (optional override for the session display label).
 * Response: `200 { success: true, status: "approved", session: { id, name, deviceType, createdAt, lastUsedAt, expiresAt } }`,
 * `404`, `409`, `410`, or error JSON via `sendErr`.
 */
router.post(
  "/auth/sso/request/:requestId/approve",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const requestId = String(req.params["requestId"] ?? "").trim();
      const record = await SsoAuthRequest.findByPk(requestId);
      if (!record) {
        res.status(404).json({ success: false, error: "SSO authorization request not found." });
        return;
      }

      if (record.status === "pending" && record.expiresAt.getTime() <= Date.now()) {
        await record.update({ status: "expired" });
      }

      if (record.status === "expired") {
        res.status(410).json({ success: false, error: "This SSO sign-on request has expired." });
        return;
      }

      if (record.status !== "pending") {
        res.status(409).json({
          success: false,
          error: `This SSO sign-on request is already ${record.status}.`,
        });
        return;
      }

      const requestedName = String((req.body as { name?: string } | undefined)?.name ?? "")
        .trim()
        .slice(0, 80);
      const finalName = requestedName || record.sessionName;

      const rawToken = generateSessionToken();
      const sessionExpiresAt = new Date(Date.now() + SSO_SESSION_TTL_MS);

      const cred = await SessionCredential.create({
        principalId: req.principal!.id,
        tokenHash: sha256Hex(rawToken),
        label: finalName,
        isSso: true,
        deviceType: record.deviceType,
        scopedContainerName: null,
        expiresAt: sessionExpiresAt,
      });

      await record.update({
        status: "approved",
        sessionName: finalName,
        approvedByUid: req.principal!.uid,
        approvedPrincipalId: req.principal!.id,
        sessionId: cred.id,
        issuedToken: rawToken,
      });

      res.json({
        success: true,
        status: "approved",
        session: {
          id: cred.id,
          name: cred.label,
          deviceType: cred.deviceType || "Other",
          createdAt: cred.createdAt.toISOString(),
          lastUsedAt: cred.lastUsedAt ? cred.lastUsedAt.toISOString() : null,
          expiresAt: cred.expiresAt ? cred.expiresAt.toISOString() : null,
        },
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/auth/sso/request/:requestId/deny`
 *
 * Denies a pending CLI SSO authorization request so the waiting CLI exits cleanly.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Path params: `requestId` — SSO request UUID.
 * Response: `200 { success: true, status: "denied" }`,
 * `404`, `409`, `410`, or error JSON via `sendErr`.
 */
router.post(
  "/auth/sso/request/:requestId/deny",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const requestId = String(req.params["requestId"] ?? "").trim();
      const record = await SsoAuthRequest.findByPk(requestId);
      if (!record) {
        res.status(404).json({ success: false, error: "SSO authorization request not found." });
        return;
      }

      if (record.status === "pending" && record.expiresAt.getTime() <= Date.now()) {
        await record.update({ status: "expired" });
        res.status(410).json({ success: false, error: "This SSO sign-on request has expired." });
        return;
      }

      if (record.status !== "pending") {
        res.status(409).json({
          success: false,
          error: `This SSO sign-on request is already ${record.status}.`,
        });
        return;
      }

      await record.update({ status: "denied" });
      res.json({ success: true, status: "denied" });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `GET /api/auth/sso/sessions`
 *
 * Lists all non-revoked CLI Single Sign-On sessions owned by the signed-in account,
 * ordered newest first with computed `active` status.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Response: `200 { success: true, sessions: Array<{ id, name, deviceType, createdAt, lastUsedAt, expiresAt, active }> }`
 * or error JSON via `sendErr`.
 */
router.get(
  "/auth/sso/sessions",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const rows = await SessionCredential.findAll({
        where: {
          principalId: req.principal!.id,
          isSso: true,
          revokedAt: null,
        },
        order: [["createdAt", "DESC"]],
      });

      const now = Date.now();
      const sessions = rows.map((row) => {
        const expired = Boolean(row.expiresAt && row.expiresAt.getTime() <= now);
        return {
          id: row.id,
          name: row.label,
          deviceType: row.deviceType || "Other",
          createdAt: row.createdAt.toISOString(),
          lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
          expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
          active: !row.revokedAt && !expired,
        };
      });

      res.json({ success: true, sessions });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `DELETE /api/auth/sso/sessions/:id`
 *
 * Permanently deletes an SSO session credential owned by the signed-in account,
 * immediately invalidating the corresponding CLI token.
 *
 * Auth: `authenticate`, `requireAccountHolder`.
 * Path params: `id` — `SessionCredential` UUID.
 * Response: `200 { success: true, message: "SSO session deleted." }`,
 * `404 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.delete(
  "/auth/sso/sessions/:id",
  authenticate,
  requireAccountHolder,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const id = String(req.params["id"] ?? "").trim();
      const row = await SessionCredential.findOne({
        where: {
          id,
          principalId: req.principal!.id,
          isSso: true,
        },
      });
      if (!row) {
        res.status(404).json({ success: false, error: "SSO session not found." });
        return;
      }
      await row.destroy();
      res.json({ success: true, message: "SSO session deleted." });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

export default router;
