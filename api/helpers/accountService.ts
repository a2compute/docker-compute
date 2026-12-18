/**
 * Account, authentication, profile, and API key management service.
 *
 * Responsibilities:
 *  - Password hashing and constant-time verification using Node's `crypto.scryptSync`.
 *  - User account registration & login backed by `UserAccounts`, `Principals`, and `SessionCredentials`.
 *  - Initial default workspace provisioning & strict per-account tenant isolation (`ownerPrincipalId`).
 *  - User profile and password lifecycle management.
 *  - Generation, listing, SHA-256 verification, and revocation of `a2c_pk_*` API keys for CLI/SDK clients.
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Op } from "sequelize";
import { sequelize } from "../db";
import { DATA_DIR } from "../paths";
import {
  ApiKey,
  Container,
  PcAccessGrant,
  PcInvite,
  Principal,
  ResourceLease,
  SessionCredential,
  SharedFolder,
  SharedFolderMount,
  Snapshot,
  SnapshotRepo,
  UserAccount,
  Workspace,
} from "../db/models";
import { generateSessionToken, sha256Hex } from "./iamService";
import { buildAvatarFilename, saveAvatarImage } from "./imageUtils";

// --- Constants & Validation ---

const USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{2,39}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface PublicUserProfile {
  id: number;
  principalId: string | null;
  username: string;
  email: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface ApiKeySummary {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  active: boolean;
  canCopy: boolean;
  createdAt: string;
}

/**
 * Creates an `Error` instance annotated with a numeric HTTP `status` property.
 *
 * @param message - Human-readable error message.
 * @param status - HTTP status code (e.g., `400`, `401`, `404`, `409`).
 * @returns An `Error` object with `status` attached.
 */
function httpError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

/**
 * Serializes a {@link UserAccount} model into a safe {@link PublicUserProfile} DTO,
 * omitting sensitive fields such as `passwordHash`.
 *
 * @param account - Persisted {@link UserAccount} Sequelize model instance.
 * @returns Public profile object safe for API responses.
 *
 * @example
 * ```ts
 * const profile = serializeUser(account);
 * ```
 */
export function serializeUser(account: UserAccount): PublicUserProfile {
  return {
    id: account.id,
    principalId: account.principalId,
    username: account.username,
    email: account.email,
    displayName: account.displayName,
    bio: account.bio,
    avatarUrl: account.avatarUrl,
    lastLoginAt: account.lastLoginAt ? account.lastLoginAt.toISOString() : null,
    createdAt: account.createdAt.toISOString(),
  };
}

/**
 * Serializes an {@link ApiKey} model into a safe {@link ApiKeySummary} DTO, computing `active`
 * and `canCopy` flags while omitting `keyHash` and `encryptedKey`.
 *
 * @param row - Persisted {@link ApiKey} Sequelize model instance.
 * @returns Safe API key summary object for listing endpoints.
 *
 * @example
 * ```ts
 * const summary = serializeApiKey(keyRow);
 * ```
 */
export function serializeApiKey(row: ApiKey): ApiKeySummary {
  const now = Date.now();
  const expired = Boolean(row.expiresAt && row.expiresAt.getTime() <= now);
  const revoked = Boolean(row.revokedAt);
  let scopes: string[] = ["*"];
  try {
    const parsed = JSON.parse(row.scopes);
    if (Array.isArray(parsed)) scopes = parsed.map(String);
    else if (row.scopes === "*") scopes = ["*"];
  } catch {
    scopes = row.scopes === "*" ? ["*"] : [row.scopes];
  }

  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    active: !revoked && !expired,
    canCopy: Boolean(row.encryptedKey) && !revoked && !expired,
    createdAt: row.createdAt.toISOString(),
  };
}

// --- Cryptographic Password Helpers ---

/**
 * Derives a randomly salted `scrypt` password hash formatted as `scrypt$<saltHex>$<hashHex>`.
 *
 * @param password - Plaintext password to hash.
 * @returns Encoded salted scrypt hash string ready for database storage.
 *
 * @example
 * ```ts
 * const hash = hashPassword("correct horse battery staple");
 * ```
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS)
    .toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verifies a plaintext password against a stored `scrypt$<saltHex>$<hashHex>` hash using
 * constant-time comparison (`crypto.timingSafeEqual`).
 *
 * @param password - Plaintext candidate password to verify.
 * @param storedHash - Stored scrypt hash string from `UserAccount.passwordHash`.
 * @returns `true` if `password` matches `storedHash`, otherwise `false`.
 *
 * @example
 * ```ts
 * const ok = verifyPassword(inputPassword, user.passwordHash);
 * ```
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const expected = Buffer.from(expectedHex, "hex");
    const actual = crypto.scryptSync(password, salt, expected.length, SCRYPT_PARAMS);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * Generates a prefixed CLI/SDK API key (`a2c_pk_<48 hex chars>`) along with its display prefix
 * and SHA-256 lookup digest.
 *
 * @returns Object containing `{ rawKey, keyPrefix, keyHash }`.
 *
 * @example
 * ```ts
 * const { rawKey, keyPrefix, keyHash } = generateApiKeyParts();
 * ```
 */
export function generateApiKeyParts(): {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const rawKey = `a2c_pk_${crypto.randomBytes(24).toString("hex")}`;
  return {
    rawKey,
    keyPrefix: rawKey.slice(0, 15),
    keyHash: sha256Hex(rawKey),
  };
}

const API_KEY_CIPHER_VERSION = "v1";
const API_KEY_AAD = Buffer.from("a2compute:api-key:v1", "utf8");
const API_KEY_SECRET_FILE = path.join(DATA_DIR, ".api-key-secret");
let cachedApiKeySecret: { source: string; key: Buffer } | null = null;

/**
 * Loads or generates the 32-byte AES-256-GCM encryption key used to protect stored user API keys,
 * preferring `A2COMPUTE_KEY_ENCRYPTION_SECRET` and falling back to a mode-0600 file in `DATA_DIR`.
 *
 * @returns 32-byte symmetric encryption key `Buffer`.
 */
function getApiKeyEncryptionKey(): Buffer {
  const envSecret = (process.env.A2COMPUTE_KEY_ENCRYPTION_SECRET ?? "").trim();
  if (envSecret) {
    const source = `env:${envSecret}`;
    if (cachedApiKeySecret?.source === source) return cachedApiKeySecret.key;
    const key = crypto.createHash("sha256").update(envSecret, "utf8").digest();
    cachedApiKeySecret = { source, key };
    return key;
  }

  if (cachedApiKeySecret?.source === API_KEY_SECRET_FILE) {
    return cachedApiKeySecret.key;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  let hex = "";
  if (fs.existsSync(API_KEY_SECRET_FILE)) {
    hex = fs.readFileSync(API_KEY_SECRET_FILE, "utf8").trim();
  }
  if (!/^[a-f0-9]{64}$/i.test(hex)) {
    const generated = crypto.randomBytes(32).toString("hex");
    try {
      fs.writeFileSync(API_KEY_SECRET_FILE, `${generated}\n`, {
        encoding: "utf8",
        mode: 0o600,
        flag: "wx",
      });
      hex = generated;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") {
        hex = fs.readFileSync(API_KEY_SECRET_FILE, "utf8").trim();
      } else {
        throw err;
      }
    }
    if (!/^[a-f0-9]{64}$/i.test(hex)) {
      throw new Error("Invalid API key encryption secret file.");
    }
  }

  const key = Buffer.from(hex, "hex");
  cachedApiKeySecret = { source: API_KEY_SECRET_FILE, key };
  return key;
}

/**
 * Encrypts a raw `a2c_pk_*` API key using AES-256-GCM with authenticated associated data so the
 * owning user can later retrieve and copy active keys.
 *
 * @param rawKey - Plaintext API key string to encrypt.
 * @returns Versioned colon-delimited ciphertext string (`v1:<ivHex>:<tagHex>:<cipherHex>`).
 *
 * @example
 * ```ts
 * const encrypted = encryptApiKeySecret(rawKey);
 * ```
 */
export function encryptApiKeySecret(rawKey: string): string {
  const key = getApiKeyEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(API_KEY_AAD);
  const encrypted = Buffer.concat([cipher.update(rawKey, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${API_KEY_CIPHER_VERSION}:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts a stored AES-256-GCM ciphertext payload previously produced by {@link encryptApiKeySecret}.
 *
 * @param payload - Versioned ciphertext string (`v1:<ivHex>:<tagHex>:<cipherHex>`).
 * @returns The decrypted plaintext API key string.
 *
 * @example
 * ```ts
 * const rawKey = decryptApiKeySecret(keyRow.encryptedKey);
 * ```
 */
export function decryptApiKeySecret(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== API_KEY_CIPHER_VERSION) {
    throw new Error("Unsupported encrypted API key format.");
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const data = Buffer.from(dataHex, "hex");
  if (iv.length !== 12 || tag.length !== 16 || data.length === 0) {
    throw new Error("Malformed encrypted API key payload.");
  }
  const key = getApiKeyEncryptionKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(API_KEY_AAD);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

// --- Account Registration, Login & Logout ---

/**
 * Registers a new user account inside a transaction, creates its linked {@link Principal}, mints a
 * 7-day web session token, claims unassigned legacy resources if this is the first account, and
 * ensures a default workspace exists.
 *
 * @param input - Registration details containing `username`, `email`, `password`, and optional `displayName`.
 * @returns A promise resolving to `{ user, sessionKey, workspace }`.
 *
 * @example
 * ```ts
 * const { user, sessionKey, workspace } = await registerAccount({
 *   username: "alice",
 *   email: "alice@example.com",
 *   password: "supersecretpassword",
 * });
 * ```
 */
export async function registerAccount(input: {
  username: string;
  email: string;
  password: string;
  displayName?: string;
}): Promise<{
  user: PublicUserProfile;
  sessionKey: string;
  workspace: { id: string; name: string };
}> {
  const cleanUsername = String(input.username ?? "").trim().toLowerCase();
  const cleanEmail = String(input.email ?? "").trim().toLowerCase();
  const rawPassword = String(input.password ?? "");
  const cleanDisplay = String(input.displayName ?? "").trim() || cleanUsername;

  if (!USERNAME_REGEX.test(cleanUsername)) {
    throw httpError(
      "Username must be 3-40 lowercase characters (letters, digits, '.', '_', '-').",
      400,
    );
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw httpError("A valid email address is required.", 400);
  }
  if (rawPassword.length < MIN_PASSWORD_LENGTH) {
    throw httpError(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      400,
    );
  }

  const existingAccount = await UserAccount.findOne({
    where: {
      [Op.or]: [{ username: cleanUsername }, { email: cleanEmail }],
    },
  });
  if (existingAccount) {
    throw httpError("An account with that username or email already exists.", 409);
  }

  const existingPrincipal = await Principal.findOne({
    where: { name: cleanUsername },
  });
  if (existingPrincipal) {
    throw httpError(
      `Identity name "${cleanUsername}" is already reserved.`,
      409,
    );
  }

  const passwordHash = hashPassword(rawPassword);
  const sessionKey = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const result = await sequelize.transaction(async (t) => {
    const totalAccountsBefore = await UserAccount.count({ transaction: t });

    const principal = await Principal.create(
      {
        name: cleanUsername,
        kind: "user",
        isSystemOwner: false,
        status: "active",
      },
      { transaction: t },
    );

    const account = await UserAccount.create(
      {
        principalId: principal.id,
        username: cleanUsername,
        email: cleanEmail,
        displayName: cleanDisplay,
        passwordHash,
        lastLoginAt: new Date(),
      },
      { transaction: t },
    );

    // Link Principal back to its master UserAccount so deleting UserAccount cascades to Principal
    await principal.update({ uid: account.id }, { transaction: t });

    await SessionCredential.create(
      {
        principalId: principal.id,
        tokenHash: sha256Hex(sessionKey),
        label: "web-session",
        scopedContainerName: null,
        expiresAt,
      },
      { transaction: t },
    );

    // On the first registered account, claim legacy unassigned (null) resources
    if (totalAccountsBefore === 0) {
      await Workspace.update(
        { ownerPrincipalId: principal.id, uid: account.id },
        { where: { ownerPrincipalId: null, uid: null }, transaction: t },
      );
      await Container.update(
        { ownerPrincipalId: principal.id, uid: account.id },
        { where: { ownerPrincipalId: null, uid: null }, transaction: t },
      );
      await SharedFolder.update(
        { ownerPrincipalId: principal.id, uid: account.id },
        { where: { ownerPrincipalId: null, uid: null }, transaction: t },
      );
      // Link child PC-scoped records belonging to claimed containers
      const claimedContainers = await Container.findAll({
        where: { uid: account.id },
        attributes: ["name"],
        transaction: t,
      });
      const claimedNames = claimedContainers.map((c) => c.name);
      if (claimedNames.length > 0) {
        await SnapshotRepo.update(
          { uid: account.id },
          { where: { containerName: claimedNames, uid: null }, transaction: t },
        );
        await Snapshot.update(
          { uid: account.id },
          { where: { containerName: claimedNames, uid: null }, transaction: t },
        );
        await PcAccessGrant.update(
          { uid: account.id },
          { where: { containerName: claimedNames, uid: null }, transaction: t },
        );
        await PcInvite.update(
          { uid: account.id },
          { where: { containerName: claimedNames, uid: null }, transaction: t },
        );
        await SharedFolderMount.update(
          { uid: account.id },
          { where: { containerName: claimedNames, uid: null }, transaction: t },
        );
        await ResourceLease.update(
          { uid: account.id },
          { where: { containerName: claimedNames, uid: null }, transaction: t },
        );
      }
    }

    let defaultWs = await Workspace.findOne({
      where: { uid: account.id },
      transaction: t,
    });
    if (!defaultWs) {
      defaultWs = await Workspace.create(
        {
          name: `${cleanDisplay}'s Workspace`,
          ownerPrincipalId: principal.id,
          uid: account.id,
        },
        { transaction: t },
      );
    }

    return { account, defaultWs };
  });

  return {
    user: serializeUser(result.account),
    sessionKey,
    workspace: { id: result.defaultWs.id, name: result.defaultWs.name },
  };
}

/**
 * Authenticates an existing user by username or email and password, ensures an active linked
 * {@link Principal}, mints a 7-day session token, and updates `lastLoginAt`.
 *
 * @param input - Login credentials containing `identifier` (username or email), `password`, and optional session `label`.
 * @returns A promise resolving to `{ user, sessionKey }`.
 *
 * @example
 * ```ts
 * const { user, sessionKey } = await loginAccount({
 *   identifier: "alice",
 *   password: "supersecretpassword",
 * });
 * ```
 */
export async function loginAccount(input: {
  identifier: string;
  password: string;
  label?: string;
}): Promise<{
  user: PublicUserProfile;
  sessionKey: string;
}> {
  const cleanId = String(input.identifier ?? "").trim().toLowerCase();
  const rawPassword = String(input.password ?? "");

  if (!cleanId || !rawPassword) {
    throw httpError("Username/email and password are required.", 400);
  }

  const account = await UserAccount.findOne({
    where: {
      [Op.or]: [{ username: cleanId }, { email: cleanId }],
    },
  });

  if (!account || !verifyPassword(rawPassword, account.passwordHash)) {
    throw httpError("Invalid username/email or password.", 401);
  }

  let principal = account.principalId
    ? await Principal.findByPk(account.principalId)
    : await Principal.findOne({ where: { uid: account.id } });

  if (!principal) {
    // Recreate linked IAM principal if it was previously deleted independently
    principal = await Principal.create({
      name: account.username,
      kind: "user",
      isSystemOwner: false,
      status: "active",
      uid: account.id,
    });
    await account.update({ principalId: principal.id });
  } else if (principal.status !== "active") {
    throw httpError("Account is disabled or revoked.", 403);
  } else if (!principal.uid) {
    await principal.update({ uid: account.id });
  }

  const sessionKey = generateSessionToken();
  await SessionCredential.create({
    principalId: principal.id,
    tokenHash: sha256Hex(sessionKey),
    label: input.label ?? "login-session",
    scopedContainerName: null,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });

  await account.update({ lastLoginAt: new Date() });

  return {
    user: serializeUser(account),
    sessionKey,
  };
}

/**
 * Marks the active {@link SessionCredential} matching `rawToken` as revoked. No-ops when empty.
 *
 * @param rawToken - Plaintext bearer session token to revoke.
 * @returns A promise that resolves once the revocation update completes.
 *
 * @example
 * ```ts
 * await logoutSession(extractTokenFromRequest(req));
 * ```
 */
export async function logoutSession(rawToken: string): Promise<void> {
  if (!rawToken) return;
  await SessionCredential.update(
    { revokedAt: new Date() },
    { where: { tokenHash: sha256Hex(rawToken), revokedAt: null } },
  );
}

// --- Profile & Password Management ---

/**
 * Fetches and serializes the public profile for the user account identified by `uid`.
 * Throws a 404 error if the account does not exist.
 *
 * @param uid - Primary key `UserAccounts.id` of the account to retrieve.
 * @returns A promise resolving to the user's {@link PublicUserProfile}.
 *
 * @example
 * ```ts
 * const profile = await getUserProfile(req.principal.uid);
 * ```
 */
export async function getUserProfile(uid: number): Promise<PublicUserProfile> {
  const account = await UserAccount.findByPk(uid);
  if (!account) {
    throw httpError("User account not found.", 404);
  }
  return serializeUser(account);
}

/**
 * Validates and persists mutable profile fields (`displayName`, `email`, `bio`, `avatarUrl`)
 * for a registered user account, handling avatar upload storage and cleanup when needed.
 *
 * @param uid - Primary key `UserAccounts.id` of the account to update.
 * @param updates - Partial profile fields to modify.
 * @returns A promise resolving to the updated {@link PublicUserProfile}.
 *
 * @example
 * ```ts
 * const updated = await updateUserProfile(1, { displayName: "Alice Doe", bio: "Systems Engineer" });
 * ```
 */
export async function updateUserProfile(
  uid: number,
  updates: {
    displayName?: string;
    email?: string;
    bio?: string | null;
    avatarUrl?: string | null;
  },
): Promise<PublicUserProfile> {
  const account = await UserAccount.findByPk(uid);
  if (!account) {
    throw httpError("User account not found.", 404);
  }

  if (updates.displayName !== undefined) {
    const clean = String(updates.displayName).trim();
    if (!clean || clean.length > 80) {
      throw httpError("Display name must be 1-80 characters.", 400);
    }
    account.displayName = clean;
  }

  if (updates.email !== undefined) {
    const cleanEmail = String(updates.email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      throw httpError("Invalid email format.", 400);
    }
    if (cleanEmail !== account.email) {
      const taken = await UserAccount.findOne({ where: { email: cleanEmail } });
      if (taken && taken.id !== account.id) {
        throw httpError("That email address is already in use.", 409);
      }
      account.email = cleanEmail;
    }
  }

  if (updates.bio !== undefined) {
    account.bio = updates.bio ? String(updates.bio).trim().slice(0, 500) : null;
  }

  if (updates.avatarUrl !== undefined) {
    const incoming = updates.avatarUrl ? String(updates.avatarUrl).trim() : null;
    if (incoming === null) {
      account.avatarUrl = saveAvatarImage({
        existingImageUrl: account.avatarUrl,
        newImage: null,
        folder: "avatar",
        filename: buildAvatarFilename(account.username, account.id),
      });
    } else if (incoming.startsWith("data:image/")) {
      account.avatarUrl = saveAvatarImage({
        existingImageUrl: account.avatarUrl,
        newImage: incoming,
        folder: "avatar",
        filename: buildAvatarFilename(account.username, account.id),
      });
    } else {
      account.avatarUrl = incoming;
    }
  }

  await account.save();
  return serializeUser(account);
}

/**
 * Updates or clears the user's profile avatar image, saving uploaded base64 images under
 * `api/uploads/avatar/` and deleting any replaced local file.
 *
 * @param uid - Primary key `UserAccounts.id` of the account to update.
 * @param img - Base64 `data:image/...` URL to save, or `null`/`""` to remove the avatar.
 * @returns A promise resolving to the updated {@link PublicUserProfile}.
 *
 * @example
 * ```ts
 * const profile = await updateUserAvatar(1, req.body.avatar);
 * ```
 */
export async function updateUserAvatar(
  uid: number,
  img: string | null | undefined,
): Promise<PublicUserProfile> {
  const account = await UserAccount.findByPk(uid);
  if (!account) {
    throw httpError("User account not found.", 404);
  }

  if (img !== null && img !== "" && (typeof img !== "string" || !img.startsWith("data:image/"))) {
    throw httpError("Invalid avatar image. Expected a base64 data URL or null to remove.", 400);
  }

  const nextFilename = saveAvatarImage({
    existingImageUrl: account.avatarUrl,
    newImage: img ?? null,
    folder: "avatar",
    filename: buildAvatarFilename(account.username, account.id),
  });

  account.avatarUrl = nextFilename;
  await account.save();
  return serializeUser(account);
}

/**
 * Updates a user's password after verifying `currentPassword` and revokes other active
 * {@link SessionCredential} rows (optionally preserving the caller's current session token).
 *
 * @param uid - Primary key `UserAccounts.id` of the account whose password is being changed.
 * @param input - Password change payload with `currentPassword`, `newPassword`, and optional `keepSessionToken`.
 * @returns A promise that resolves once the password is saved and other sessions are revoked.
 *
 * @example
 * ```ts
 * await changeUserPassword(1, {
 *   currentPassword: "old-password",
 *   newPassword: "new-strong-password",
 *   keepSessionToken: currentToken,
 * });
 * ```
 */
export async function changeUserPassword(
  uid: number,
  input: { currentPassword: string; newPassword: string; keepSessionToken?: string | null },
): Promise<void> {
  const account = await UserAccount.findByPk(uid);
  if (!account) {
    throw httpError("User account not found.", 404);
  }

  if (!verifyPassword(String(input.currentPassword ?? ""), account.passwordHash)) {
    throw httpError("Current password is incorrect.", 401);
  }

  const newPwd = String(input.newPassword ?? "");
  if (newPwd.length < MIN_PASSWORD_LENGTH) {
    throw httpError(
      `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      400,
    );
  }

  account.passwordHash = hashPassword(newPwd);
  await account.save();

  const whereClause: Record<string, unknown> = {
    principalId: account.principalId,
    revokedAt: null,
  };
  if (input.keepSessionToken) {
    whereClause.tokenHash = { [Op.ne]: sha256Hex(input.keepSessionToken) };
  }
  await SessionCredential.update({ revokedAt: new Date() }, { where: whereClause });
}

// --- Public API Key Management (for a2compute CLI & SDK) ---

/**
 * Generates, encrypts, and stores a new personal API key owned by a user account.
 *
 * @param input - Key creation options containing `uid`, `principalId`, `name`, optional `expiresInDays`, and optional `scopes`.
 * @returns A promise resolving to `{ apiKey, rawKey }` with the serialized summary and raw key secret.
 *
 * @example
 * ```ts
 * const { apiKey, rawKey } = await createUserApiKey({
 *   uid: 1,
 *   principalId: principal.id,
 *   name: "CI Runner",
 *   expiresInDays: 90,
 * });
 * ```
 */
export async function createUserApiKey(input: {
  uid: number;
  principalId: string;
  name: string;
  expiresInDays?: number | null;
  scopes?: string[];
}): Promise<{ apiKey: ApiKeySummary; rawKey: string }> {
  const cleanName = String(input.name ?? "").trim();
  if (!cleanName || cleanName.length > 64) {
    throw httpError("API key name must be 1-64 characters.", 400);
  }

  let expiresAt: Date | null = null;
  if (input.expiresInDays !== undefined && input.expiresInDays !== null) {
    const days = Number(input.expiresInDays);
    if (!Number.isFinite(days) || days < 1 || days > 3650) {
      throw httpError("expiresInDays must be between 1 and 3650.", 400);
    }
    expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  const { rawKey, keyPrefix, keyHash } = generateApiKeyParts();
  const scopesValue =
    Array.isArray(input.scopes) && input.scopes.length > 0
      ? JSON.stringify(input.scopes)
      : "*";

  const created = await ApiKey.create({
    uid: input.uid,
    principalId: input.principalId,
    name: cleanName,
    keyPrefix,
    keyHash,
    encryptedKey: encryptApiKeySecret(rawKey),
    scopes: scopesValue,
    expiresAt,
  });

  return {
    apiKey: serializeApiKey(created),
    rawKey,
  };
}

/**
 * Lists all API keys belonging to `uid` ordered newest-first as safe {@link ApiKeySummary} DTOs.
 *
 * @param uid - Primary key `UserAccounts.id` whose API keys should be listed.
 * @returns A promise resolving to an array of {@link ApiKeySummary} entries.
 *
 * @example
 * ```ts
 * const keys = await listUserApiKeys(1);
 * ```
 */
export async function listUserApiKeys(uid: number): Promise<ApiKeySummary[]> {
  const rows = await ApiKey.findAll({
    where: { uid },
    order: [["createdAt", "DESC"]],
  });
  return rows.map(serializeApiKey);
}

/**
 * Decrypts and returns the plaintext `a2c_pk_*` secret for an active, non-expired API key owned by `uid`.
 *
 * @param uid - Primary key `UserAccounts.id` of the key owner.
 * @param keyId - UUID primary key of the {@link ApiKey} record.
 * @returns A promise resolving to the decrypted plaintext API key string.
 *
 * @example
 * ```ts
 * const secret = await getUserApiKeySecret(1, keyId);
 * ```
 */
export async function getUserApiKeySecret(uid: number, keyId: string): Promise<string> {
  const row = await ApiKey.findOne({ where: { id: keyId, uid } });
  if (!row) {
    throw httpError("API key not found.", 404);
  }
  if (row.revokedAt) {
    throw httpError("Cannot copy a revoked API key.", 400);
  }
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
    throw httpError("Cannot copy an expired API key.", 400);
  }
  if (!row.encryptedKey) {
    throw httpError(
      "This API key was created before key copying was enabled and cannot be retrieved.",
      409,
    );
  }
  try {
    return decryptApiKeySecret(row.encryptedKey);
  } catch {
    throw httpError("Failed to decrypt API key.", 500);
  }
}

/**
 * Permanently revokes and deletes an API key owned by `uid`. Throws a 404 error if not found.
 *
 * @param uid - Primary key `UserAccounts.id` of the key owner.
 * @param keyId - UUID primary key of the {@link ApiKey} record to remove.
 * @returns A promise that resolves once the API key record is deleted.
 *
 * @example
 * ```ts
 * await revokeUserApiKey(1, keyId);
 * ```
 */
export async function revokeUserApiKey(uid: number, keyId: string): Promise<void> {
  const row = await ApiKey.findOne({ where: { id: keyId, uid } });
  if (!row) {
    throw httpError("API key not found.", 404);
  }
  // [Deprecated] this revoke method will only update the rovoked data but will still kep it in db
  // if (!row.revokedAt) {
  //   row.revokedAt = new Date();
  //   await row.save();
  // }

  // new approach: delete it
  await row.destroy();
}
