/**
 * Identity & Access Management (IAM) service.
 *
 * Handles:
 *  - Local owner bootstrap (`local-owner`)
 *  - Session credential minting & SHA-256 verification
 *  - Ed25519 public-key request signing & challenge-response verification
 *  - Per-PC RBAC permission resolution (`PcAccessGrant`)
 *  - Optional per-agent Linux OS user provisioning inside containers
 *  - Advisory GUI / resource lease enforcement
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { IncomingMessage } from "http";
import type { Request } from "express";
import { Op, type Transaction } from "sequelize";
import {
  ALL_PC_PERMISSIONS,
  ROLE_PERMISSION_MAP,
  type PcPermission,
  type PcRole,
} from "../config";
import { DATA_DIR } from "../paths";
import {
  ApiKey,
  Container,
  PcAccessGrant,
  Principal,
  ResourceLease,
  SessionCredential,
  UserAccount,
} from "../db/models";
import { execFilePromise, spawnDocker } from "./docker";
import type { AuthenticatedPrincipal } from "../types";

// --- Constants ---

const OWNER_KEY_FILE = path.join(DATA_DIR, ".owner-session");
const SIGNATURE_MAX_SKEW_MS = 60_000;
const NONCE_TTL_MS = 120_000;
const CHALLENGE_TTL_MS = 120_000;

// Short-lived in-memory replay protection caches
const usedNonces = new Map<string, number>();
const pendingChallenges = new Map<
  string,
  { principalId: string; nonce: string; expiresAt: number }
>();

// Clean expired nonces/challenges periodically
setInterval(() => {
  const now = Date.now();
  for (const [k, exp] of usedNonces) {
    if (exp <= now) usedNonces.delete(k);
  }
  for (const [k, ch] of pendingChallenges) {
    if (ch.expiresAt <= now) pendingChallenges.delete(k);
  }
}, 60_000).unref();

// --- Crypto & token helpers ---

/**
 * Computes the lowercase hexadecimal SHA-256 digest of a UTF-8 string.
 *
 * @param raw - Plaintext token or input string to hash.
 * @returns 64-character lowercase hex SHA-256 digest.
 *
 * @example
 * ```ts
 * const digest = sha256Hex("a2c_sess_1234");
 * ```
 */
export function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

/**
 * Generates a cryptographically random bearer session token prefixed with `a2c_sess_`.
 *
 * @returns Newly generated session token string (`a2c_sess_<48 hex chars>`).
 *
 * @example
 * ```ts
 * const token = generateSessionToken();
 * ```
 */
export function generateSessionToken(): string {
  return `a2c_sess_${crypto.randomBytes(24).toString("hex")}`;
}

/**
 * Generates a cryptographically random PC invitation token prefixed with `a2c_inv_`.
 *
 * @returns Newly generated invite token string (`a2c_inv_<40 hex chars>`).
 *
 * @example
 * ```ts
 * const inviteToken = generateInviteToken();
 * ```
 */
export function generateInviteToken(): string {
  return `a2c_inv_${crypto.randomBytes(20).toString("hex")}`;
}

/**
 * Reports whether strict authentication is enforced (`A2COMPUTE_AUTH_MODE !== "bootstrap"`).
 *
 * @returns `true` if unauthenticated requests must be rejected with HTTP 401, otherwise `false`.
 *
 * @example
 * ```ts
 * if (isAuthEnforced()) {
 *   // reject requests missing credentials
 * }
 * ```
 */
export function isAuthEnforced(): boolean {
  return process.env.A2COMPUTE_AUTH_MODE !== "bootstrap";
}

/**
 * Reports whether unauthenticated requests may fall back to the local bootstrap owner principal
 * (`A2COMPUTE_AUTH_MODE === "bootstrap"`).
 *
 * @returns `true` when running in bootstrap fallback mode, otherwise `false`.
 *
 * @example
 * ```ts
 * const canFallback = allowBootstrapFallback();
 * ```
 */
export function allowBootstrapFallback(): boolean {
  return process.env.A2COMPUTE_AUTH_MODE === "bootstrap";
}

/**
 * Hydrates an IAM {@link Principal} record and its linked {@link UserAccount} (if any) into a
 * normalized {@link AuthenticatedPrincipal} object attached to HTTP requests and WebSockets.
 *
 * @param principal - Persisted {@link Principal} model instance.
 * @param opts - Hydration options specifying `authMethod`, optional `scopedContainerName`, and optional preloaded `account`.
 * @returns A promise resolving to the hydrated {@link AuthenticatedPrincipal}.
 *
 * @example
 * ```ts
 * const authPrincipal = await toAuthenticatedPrincipal(principal, { authMethod: "session" });
 * ```
 */
export async function toAuthenticatedPrincipal(
  principal: Principal,
  opts: {
    authMethod: AuthenticatedPrincipal["authMethod"];
    scopedContainerName?: string | null;
    account?: UserAccount | null;
  },
): Promise<AuthenticatedPrincipal> {
  const account =
    opts.account !== undefined
      ? opts.account
      : principal.uid
        ? await UserAccount.findByPk(principal.uid)
        : await UserAccount.findOne({ where: { principalId: principal.id } });

  return {
    id: principal.id,
    name: principal.name,
    kind: principal.kind,
    isSystemOwner: principal.isSystemOwner,
    hasAccount: Boolean(account),
    uid: account?.id ?? null,
    displayName: account?.displayName ?? principal.name,
    email: account?.email ?? null,
    scopedContainerName: opts.scopedContainerName ?? null,
    authMethod: opts.authMethod,
  };
}

/**
 * Resolves the owning `UserAccounts.id` (`uid`) for a container name, falling back to its
 * `ownerPrincipalId` account lookup or `fallbackUid`.
 *
 * @param containerName - Canonical container name to look up.
 * @param fallbackUid - Fallback integer user ID returned when no container owner is found. Defaults to `null`.
 * @returns A promise resolving to the owning account `uid` or `null`.
 *
 * @example
 * ```ts
 * const ownerUid = await resolvePcOwnerUid("dev-pc", req.principal?.uid ?? null);
 * ```
 */
export async function resolvePcOwnerUid(
  containerName: string,
  fallbackUid: number | null = null,
): Promise<number | null> {
  const container = await Container.findOne({ where: { name: containerName } });
  if (container?.uid !== null && container?.uid !== undefined) return container.uid;
  if (container?.ownerPrincipalId) {
    const acc = await UserAccount.findOne({
      where: { principalId: container.ownerPrincipalId },
    });
    if (acc) return acc.id;
  }
  return fallbackUid;
}

/**
 * Determines whether the given principal is permitted to create and manage fleet resources
 * (true for registered account holders and the system owner; false for invited-only collaborators).
 *
 * @param principal - Authenticated principal to inspect, or `null`/`undefined`.
 * @returns `true` if the principal is the system owner or has a registered user account.
 *
 * @example
 * ```ts
 * if (!canManageAccountResources(req.principal)) return res.status(403).end();
 * ```
 */
export function canManageAccountResources(
  principal?: AuthenticatedPrincipal | null,
): boolean {
  return Boolean(principal && (principal.isSystemOwner || principal.hasAccount));
}

/**
 * Determines whether a principal owns a tenant resource based on system-owner privilege,
 * matching integer `uid`, or matching `ownerPrincipalId`.
 *
 * @param principal - Authenticated caller principal, or `null`/`undefined`.
 * @param ownerPrincipalId - Resource's `ownerPrincipalId` UUID, if any.
 * @param uid - Optional resource owner `UserAccounts.id`.
 * @returns `true` if `principal` owns the resource or is the system owner, otherwise `false`.
 *
 * @example
 * ```ts
 * const isOwner = ownsResource(req.principal, workspace.ownerPrincipalId, workspace.uid);
 * ```
 */
export function ownsResource(
  principal: AuthenticatedPrincipal | null | undefined,
  ownerPrincipalId: string | null | undefined,
  uid?: number | null,
): boolean {
  if (!principal) return false;
  if (principal.isSystemOwner) return true;
  if (principal.uid && uid && uid === principal.uid) return true;
  if (ownerPrincipalId && ownerPrincipalId === principal.id) return true;
  return false;
}

/**
 * Resolves and validates the concrete list of {@link PcPermission} scopes for a named RBAC preset
 * or a `"custom"` permission array. Throws a 400 error if the role or custom list is invalid.
 *
 * @param role - Named role preset (`"owner"`, `"operator"`, `"contributor"`, `"viewer"`, or `"custom"`).
 * @param customPermissions - Explicit permission strings required when `role === "custom"`.
 * @returns Deduplicated array of validated {@link PcPermission} scopes.
 *
 * @example
 * ```ts
 * const perms = resolveRolePermissions("contributor");
 * ```
 */
export function resolveRolePermissions(
  role: PcRole,
  customPermissions?: string[],
): PcPermission[] {
  if (role !== "custom") {
    const preset = ROLE_PERMISSION_MAP[role];
    if (!preset) {
      throw Object.assign(new Error(`Invalid role "${role}".`), { status: 400 });
    }
    return [...preset];
  }

  const validSet = new Set<string>(ALL_PC_PERMISSIONS);
  const filtered = (customPermissions ?? []).filter((p): p is PcPermission =>
    validSet.has(p),
  );
  if (filtered.length === 0) {
    throw Object.assign(
      new Error("Custom role requires at least one valid permission."),
      { status: 400 },
    );
  }
  return [...new Set(filtered)];
}

/**
 * Safely parses a JSON-encoded permissions column from a {@link PcAccessGrant} or {@link PcInvite}.
 *
 * @param rawJson - JSON string representing a permission array.
 * @returns Parsed array of {@link PcPermission} scopes, or `[]` if parsing fails.
 *
 * @example
 * ```ts
 * const scopes = parseGrantPermissions(grant.permissions);
 * ```
 */
export function parseGrantPermissions(rawJson: string): PcPermission[] {
  try {
    const parsed = JSON.parse(rawJson);
    return Array.isArray(parsed) ? (parsed as PcPermission[]) : [];
  } catch {
    return [];
  }
}

// --- Bootstrap ---

let cachedOwnerPrincipal: Principal | null = null;

/**
 * Ensures the local system-owner {@link Principal} (`local-owner`) and its initial bootstrap
 * session credential file exist on disk. Invoked once during API startup after DB sync.
 *
 * @returns A promise that resolves once the owner principal and bootstrap session are ensured.
 *
 * @example
 * ```ts
 * await connect();
 * await bootstrapIam();
 * ```
 */
export async function bootstrapIam(): Promise<void> {
  let owner = await Principal.findOne({ where: { isSystemOwner: true } });
  if (!owner) {
    owner = await Principal.create({
      name: "local-owner",
      kind: "user",
      isSystemOwner: true,
      status: "active",
    });
  }
  cachedOwnerPrincipal = owner;

  if (!fs.existsSync(OWNER_KEY_FILE)) {
    const token = generateSessionToken();
    await SessionCredential.create({
      principalId: owner.id,
      tokenHash: sha256Hex(token),
      label: "local-owner-bootstrap",
      scopedContainerName: null,
      expiresAt: null,
    });
    fs.writeFileSync(OWNER_KEY_FILE, token + "\n", { mode: 0o600 });
    console.log(`[iam] Bootstrapped local-owner principal (key saved at ${OWNER_KEY_FILE})`);
  }
}

/**
 * Returns the cached (or DB-loaded) host system-owner principal hydrated with `authMethod: "bootstrap"`.
 *
 * @returns A promise resolving to the system owner's {@link AuthenticatedPrincipal}.
 *
 * @example
 * ```ts
 * const owner = await getOwnerPrincipal();
 * ```
 */
export async function getOwnerPrincipal(): Promise<AuthenticatedPrincipal> {
  const owner =
    cachedOwnerPrincipal ??
    (await Principal.findOne({ where: { isSystemOwner: true } }));
  if (!owner) {
    throw new Error("System owner principal is not initialized.");
  }
  cachedOwnerPrincipal = owner;
  return toAuthenticatedPrincipal(owner, {
    authMethod: "bootstrap",
    account: null,
  });
}

// --- Credential Verification ---

/**
 * Verifies an `a2c_sess_*` bearer session token against `SessionCredentials`, checking revocation,
 * expiration, and active principal status, and asynchronously refreshes `lastUsedAt`.
 *
 * @param rawToken - Raw bearer session token string to verify.
 * @returns A promise resolving to the {@link AuthenticatedPrincipal} if valid, or `null` otherwise.
 *
 * @example
 * ```ts
 * const principal = await verifySessionToken(bearerToken);
 * ```
 */
export async function verifySessionToken(
  rawToken: string,
): Promise<AuthenticatedPrincipal | null> {
  if (!rawToken || !rawToken.startsWith("a2c_sess_")) return null;
  const cred = await SessionCredential.findOne({
    where: { tokenHash: sha256Hex(rawToken) },
  });
  if (!cred || cred.revokedAt) return null;
  if (cred.expiresAt && cred.expiresAt.getTime() <= Date.now()) return null;

  const principal = await Principal.findByPk(cred.principalId);
  if (!principal || principal.status !== "active") return null;

  // Non-blocking lastUsedAt update
  cred.update({ lastUsedAt: new Date() }).catch(() => {});

  return toAuthenticatedPrincipal(principal, {
    authMethod: cred.isSso ? "sso" : "session",
    scopedContainerName: cred.scopedContainerName,
  });
}

/**
 * Verifies an `a2c_pk_*` personal API key against `ApiKeys`, auto-provisioning a linked
 * {@link Principal} if missing, updating `lastUsedAt`, and returning the authenticated principal.
 *
 * @param rawKey - Raw `a2c_pk_*` API key string to verify.
 * @returns A promise resolving to the {@link AuthenticatedPrincipal} if valid, or `null` otherwise.
 *
 * @example
 * ```ts
 * const principal = await verifyApiKeyToken(apiKey);
 * ```
 */
export async function verifyApiKeyToken(
  rawKey: string,
): Promise<AuthenticatedPrincipal | null> {
  if (!rawKey || !rawKey.startsWith("a2c_pk_")) return null;
  const keyRow = await ApiKey.findOne({
    where: { keyHash: sha256Hex(rawKey) },
  });
  if (!keyRow || keyRow.revokedAt) return null;
  if (keyRow.expiresAt && keyRow.expiresAt.getTime() <= Date.now()) return null;

  const account = await UserAccount.findByPk(keyRow.uid);
  if (!account) return null;

  let principal = keyRow.principalId
    ? await Principal.findByPk(keyRow.principalId)
    : await Principal.findOne({ where: { uid: account.id } });

  if (!principal) {
    principal = await Principal.create({
      name: account.username,
      kind: "user",
      isSystemOwner: false,
      status: "active",
      uid: account.id,
    });
    await account.update({ principalId: principal.id });
    await keyRow.update({ principalId: principal.id }).catch(() => {});
  }
  if (principal.status !== "active") return null;

  keyRow.update({ lastUsedAt: new Date() }).catch(() => {});

  return toAuthenticatedPrincipal(principal, {
    authMethod: "apikey",
    account,
  });
}

/**
 * Verifies Ed25519 signed HTTP request headers (`x-a2c-key-id`, `x-a2c-timestamp`, `x-a2c-nonce`,
 * `x-a2c-signature`) with timestamp skew enforcement and in-memory nonce replay protection.
 *
 * @param params - Signed request metadata including `keyId`, `timestamp`, `nonce`, base64 `signature`, HTTP `method`, and `pathWithQuery`.
 * @returns A promise resolving to the {@link AuthenticatedPrincipal} when the signature is valid, or `null` otherwise.
 *
 * @example
 * ```ts
 * const principal = await verifyPublicKeyHeaders({
 *   keyId: "agent-1",
 *   timestamp: String(Date.now()),
 *   nonce: "abc12345",
 *   signature: base64Sig,
 *   method: "GET",
 *   pathWithQuery: "/api/containers",
 * });
 * ```
 */
export async function verifyPublicKeyHeaders(params: {
  keyId: string;
  timestamp: string;
  nonce: string;
  signature: string;
  method: string;
  pathWithQuery: string;
}): Promise<AuthenticatedPrincipal | null> {
  const ts = Number(params.timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > SIGNATURE_MAX_SKEW_MS) {
    return null;
  }
  if (!params.nonce || params.nonce.length < 8 || params.nonce.length > 128) {
    return null;
  }

  const nonceKey = `${params.keyId}:${params.nonce}`;
  if (usedNonces.has(nonceKey)) return null;

  const principal = await Principal.findOne({
    where: {
      [Op.or]: [{ id: params.keyId }, { name: params.keyId }],
      status: "active",
    },
  });
  if (!principal || !principal.publicKey) return null;

  const payload = `${params.method.toUpperCase()}\n${params.pathWithQuery}\n${params.timestamp}\n${params.nonce}`;
  let valid = false;
  try {
    valid = crypto.verify(
      null,
      Buffer.from(payload, "utf8"),
      principal.publicKey,
      Buffer.from(params.signature, "base64"),
    );
  } catch {
    valid = false;
  }
  if (!valid) return null;

  usedNonces.set(nonceKey, Date.now() + NONCE_TTL_MS);

  return toAuthenticatedPrincipal(principal, { authMethod: "publickey" });
}

/**
 * Creates a short-lived Ed25519 authentication challenge nonce for an active principal with a
 * registered public key.
 *
 * @param principalKeyId - Principal UUID or unique name identifying the key holder.
 * @returns A promise resolving to `{ challengeId, nonce, expiresAt }`.
 *
 * @example
 * ```ts
 * const challenge = await createAuthChallenge("agent-1");
 * ```
 */
export async function createAuthChallenge(principalKeyId: string): Promise<{
  challengeId: string;
  nonce: string;
  expiresAt: string;
}> {
  const principal = await Principal.findOne({
    where: {
      [Op.or]: [{ id: principalKeyId }, { name: principalKeyId }],
      status: "active",
    },
  });
  if (!principal || !principal.publicKey) {
    throw Object.assign(
      new Error("Active principal with a registered public key not found."),
      { status: 404 },
    );
  }

  const challengeId = crypto.randomUUID();
  const nonce = crypto.randomBytes(24).toString("hex");
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;
  pendingChallenges.set(challengeId, {
    principalId: principal.id,
    nonce,
    expiresAt,
  });

  return {
    challengeId,
    nonce,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

/**
 * Verifies a signed Ed25519 challenge response, consumes the one-time challenge, and mints a
 * 24-hour session token for the authenticated principal.
 *
 * @param challengeId - Challenge UUID previously issued by {@link createAuthChallenge}.
 * @param signatureBase64 - Base64-encoded Ed25519 signature over the challenge `nonce`.
 * @returns A promise resolving to `{ sessionKey, expiresAt, principal }`.
 *
 * @example
 * ```ts
 * const session = await verifyAuthChallenge(challenge.challengeId, signatureB64);
 * ```
 */
export async function verifyAuthChallenge(
  challengeId: string,
  signatureBase64: string,
): Promise<{
  sessionKey: string;
  expiresAt: string;
  principal: { id: string; name: string; kind: string };
}> {
  const ch = pendingChallenges.get(challengeId);
  pendingChallenges.delete(challengeId);
  if (!ch || ch.expiresAt <= Date.now()) {
    throw Object.assign(new Error("Challenge expired or invalid."), { status: 401 });
  }

  const principal = await Principal.findByPk(ch.principalId);
  if (!principal || principal.status !== "active" || !principal.publicKey) {
    throw Object.assign(new Error("Principal not active or missing public key."), {
      status: 401,
    });
  }

  let valid = false;
  try {
    valid = crypto.verify(
      null,
      Buffer.from(ch.nonce, "utf8"),
      principal.publicKey,
      Buffer.from(signatureBase64, "base64"),
    );
  } catch {
    valid = false;
  }

  if (!valid) {
    throw Object.assign(new Error("Invalid public-key signature."), { status: 401 });
  }

  const sessionKey = generateSessionToken();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await SessionCredential.create({
    principalId: principal.id,
    tokenHash: sha256Hex(sessionKey),
    label: "publickey-challenge",
    scopedContainerName: null,
    expiresAt,
  });

  return {
    sessionKey,
    expiresAt: expiresAt.toISOString(),
    principal: { id: principal.id, name: principal.name, kind: principal.kind },
  };
}

/**
 * Extracts a raw credential string from `Authorization: Bearer <token>`, `x-api-key`,
 * or the `?token=` query parameter of an incoming HTTP request.
 *
 * @param req - HTTP request object exposing `headers` and optional `url`.
 * @returns The extracted trimmed token string, or `""` if no token is present.
 *
 * @example
 * ```ts
 * const token = extractTokenFromRequest(req);
 * ```
 */
export function extractTokenFromRequest(
  req: Pick<IncomingMessage, "headers" | "url">,
): string {
  const authHeader = String(req.headers["authorization"] ?? "").trim();
  const apiKeyHeader = String(req.headers["x-api-key"] ?? "").trim();

  if (authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (apiKeyHeader) {
    return apiKeyHeader;
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, "http://localhost");
      return parsed.searchParams.get("token") ?? "";
    } catch {
      // ignore malformed URL
    }
  }
  return "";
}

/**
 * Extracts and verifies credentials from an Express or Node `IncomingMessage` request, supporting
 * session tokens (`a2c_sess_*`), API keys (`a2c_pk_*`), and Ed25519 signed headers.
 *
 * @param req - Incoming HTTP request with `headers`, `url`, `method`, and optional `originalUrl`.
 * @returns A promise resolving to the verified {@link AuthenticatedPrincipal}, `"invalid"` if supplied credentials failed verification, or `null` if no credentials were provided.
 *
 * @example
 * ```ts
 * const resolved = await resolvePrincipalFromHeaders(req);
 * ```
 */
export async function resolvePrincipalFromHeaders(
  req: Pick<IncomingMessage, "headers" | "url" | "method"> & {
    originalUrl?: string;
  },
): Promise<AuthenticatedPrincipal | "invalid" | null> {
  const token = extractTokenFromRequest(req);

  if (token) {
    const verified = token.startsWith("a2c_pk_")
      ? await verifyApiKeyToken(token)
      : await verifySessionToken(token);
    return verified ?? "invalid";
  }

  const keyId = String(req.headers["x-a2c-key-id"] ?? "").trim();
  const timestamp = String(req.headers["x-a2c-timestamp"] ?? "").trim();
  const nonce = String(req.headers["x-a2c-nonce"] ?? "").trim();
  const signature = String(req.headers["x-a2c-signature"] ?? "").trim();

  if (keyId || signature) {
    if (!keyId || !timestamp || !nonce || !signature) return "invalid";
    const verified = await verifyPublicKeyHeaders({
      keyId,
      timestamp,
      nonce,
      signature,
      method: req.method ?? "GET",
      pathWithQuery: req.originalUrl ?? req.url ?? "/",
    });
    return verified ?? "invalid";
  }

  return null;
}

// --- PC Resolution & RBAC ---

/**
 * Resolves a route container identifier (canonical name, short Docker ID, or database UUID)
 * to its canonical Docker container name by querying SQLite first and falling back to `docker inspect`.
 *
 * @param identifier - Container name, short Docker ID, or database UUID.
 * @returns A promise resolving to the canonical container name (or the original `identifier` as fallback).
 *
 * @example
 * ```ts
 * const name = await resolveCanonicalContainerName(req.params.identifier);
 * ```
 */
export async function resolveCanonicalContainerName(
  identifier: string,
): Promise<string> {
  const byDb = await Container.findOne({
    where: {
      [Op.or]: [
        { name: identifier },
        { dockerId: identifier },
        { uuid: identifier },
      ],
    },
  });
  if (byDb) return byDb.name;

  try {
    const raw = await execFilePromise("docker", [
      "inspect",
      "--format",
      "{{.Name}}",
      identifier,
    ]);
    const clean = raw.replace(/^\/+/, "").trim();
    if (clean) return clean;
  } catch {
    // fallback to raw identifier
  }
  return identifier;
}

/**
 * Computes the effective RBAC grant, role, permissions, and Linux `osUser` for a principal
 * targeting a specific container, accounting for session container scoping, ownership, and
 * active {@link PcAccessGrant} rows.
 *
 * @param principal - Authenticated caller principal.
 * @param containerName - Canonical name of the target container.
 * @returns A promise resolving to `{ allowed, viaGrant, permissions, role, osUser }`.
 *
 * @example
 * ```ts
 * const grant = await getGrantForPrincipal(req.principal, "dev-pc");
 * ```
 */
export async function getGrantForPrincipal(
  principal: AuthenticatedPrincipal,
  containerName: string,
): Promise<{
  allowed: boolean;
  viaGrant: boolean;
  permissions: PcPermission[];
  role: PcRole | null;
  osUser: string | null;
}> {
  if (principal.scopedContainerName && principal.scopedContainerName !== containerName) {
    return { allowed: false, viaGrant: false, permissions: [], role: null, osUser: null };
  }

  if (principal.isSystemOwner) {
    return {
      allowed: true,
      viaGrant: false,
      permissions: [...ALL_PC_PERMISSIONS],
      role: "owner",
      osUser: null,
    };
  }

  // Account holders have full owner permissions on PCs they directly own
  const container = await Container.findOne({ where: { name: containerName } });
  if (
    (container?.uid && principal.uid && container.uid === principal.uid) ||
    (container?.ownerPrincipalId && container.ownerPrincipalId === principal.id)
  ) {
    return {
      allowed: true,
      viaGrant: false,
      permissions: [...ALL_PC_PERMISSIONS],
      role: "owner",
      osUser: null,
    };
  }

  const grant = await PcAccessGrant.findOne({
    where: { containerName, principalId: principal.id },
  });
  if (!grant || grant.revokedAt) {
    return { allowed: false, viaGrant: false, permissions: [], role: null, osUser: null };
  }
  if (grant.expiresAt && grant.expiresAt.getTime() <= Date.now()) {
    return { allowed: false, viaGrant: false, permissions: [], role: null, osUser: null };
  }

  return {
    allowed: true,
    viaGrant: true,
    permissions: parseGrantPermissions(grant.permissions),
    role: grant.role,
    osUser: grant.osUser,
  };
}

/**
 * Checks whether an authenticated principal holds a specific {@link PcPermission} scope on a container.
 *
 * @param principal - Authenticated caller principal.
 * @param containerName - Canonical name of the target container.
 * @param requiredScope - Granular permission scope to verify (e.g., `"pc:view"` or `"pc:exec"`).
 * @returns A promise resolving to `{ allowed, osUser }` indicating authorization and any assigned Linux user.
 *
 * @example
 * ```ts
 * const { allowed, osUser } = await principalHasPermission(principal, "dev-pc", "pc:exec");
 * ```
 */
export async function principalHasPermission(
  principal: AuthenticatedPrincipal,
  containerName: string,
  requiredScope: PcPermission,
): Promise<{ allowed: boolean; osUser: string | null }> {
  const res = await getGrantForPrincipal(principal, containerName);
  if (!res.allowed) return { allowed: false, osUser: null };
  return {
    allowed: res.permissions.includes(requiredScope),
    osUser: res.osUser,
  };
}

/**
 * Provisions a dedicated non-root Linux OS user inside a running container and adds it to the
 * shared-folder collaboration group `a2cshared`. No-ops for `"root"`.
 *
 * @param containerName - Canonical name of the running target container.
 * @param osUser - Lowercase Linux username (2-31 chars) to create or ensure.
 * @returns A promise that resolves once the OS user and group membership are configured.
 *
 * @example
 * ```ts
 * await ensureContainerOsUser("dev-pc", "agent_alice");
 * ```
 */
export async function ensureContainerOsUser(
  containerName: string,
  osUser: string,
): Promise<void> {
  if (!/^[a-z_][a-z0-9_-]{1,30}$/.test(osUser)) {
    throw Object.assign(
      new Error("osUser must be a valid lowercase Linux username (2-31 chars)."),
      { status: 400 },
    );
  }
  if (osUser === "root") return;

  const script =
    `groupadd -g 2900 -f a2cshared && ` +
    `(id -u ${osUser} >/dev/null 2>&1 || useradd -m -s /bin/bash -G a2cshared ${osUser}) && ` +
    `usermod -aG a2cshared ${osUser}`;

  const res = await spawnDocker(["exec", containerName, "bash", "-c", script]);
  if (res.exitCode !== 0) {
    throw new Error(
      `Failed to provision OS user "${osUser}" in "${containerName}": ${res.stderr || res.stdout}`,
    );
  }
}

/**
 * Derives a human-readable actor identifier from an Express request for activity audit logs.
 * Uses the verified principal identity when authenticated, falling back to `x-agent-name` or IP in bootstrap mode.
 *
 * @param req - Incoming Express HTTP request.
 * @returns Actor label string stored in the container's activity history.
 *
 * @example
 * ```ts
 * logActivity("dev-pc", { activityType: "click", agent: auditAgentFromReq(req), command: "click(10, 20)" });
 * ```
 */
export function auditAgentFromReq(req: Request): string {
  if (req.principal && req.principal.authMethod !== "bootstrap") {
    return `${req.principal.name} (${req.principal.kind})`;
  }
  return String(
    req.headers["x-agent-name"] ??
      req.principal?.name ??
      req.headers["x-forwarded-for"] ??
      req.ip ??
      "unknown",
  );
}

// --- Advisory Resource Locks ---

/**
 * Verifies that a collaborative container resource (such as `"gui"`) is not currently locked
 * by another principal, pruning expired leases and throwing HTTP 409 Conflict if held by someone else.
 *
 * @param containerName - Canonical name of the target container.
 * @param resource - Resource lock identifier (e.g., `"gui"`).
 * @param principal - Authenticated principal attempting to use the resource.
 * @returns A promise that resolves if the resource is unlocked or owned by `principal`, or rejects with a 409 error.
 *
 * @example
 * ```ts
 * await assertResourceUnlocked("dev-pc", "gui", req.principal);
 * ```
 */
export async function assertResourceUnlocked(
  containerName: string,
  resource: string,
  principal: AuthenticatedPrincipal,
): Promise<void> {
  const lease = await ResourceLease.findOne({
    where: { containerName, resource },
  });
  if (!lease) return;

  if (lease.expiresAt.getTime() <= Date.now()) {
    await lease.destroy().catch(() => {});
    return;
  }

  if (lease.holderPrincipalId !== principal.id) {
    throw Object.assign(
      new Error(
        `Resource "${resource}" on "${containerName}" is locked by ${lease.holderName} until ${lease.expiresAt.toISOString()}.`,
      ),
      { status: 409 },
    );
  }
}

/**
 * Cleans up container-scoped session credentials and resource leases for a removed member
 * and hard-deletes the associated {@link Principal} record when it is a standalone collaborator
 * identity (not a system owner, not linked to a registered {@link UserAccount}, and holding
 * no remaining active {@link PcAccessGrant} rows on other containers).
 *
 * @param principalId - UUID of the principal whose container grant was removed.
 * @param containerName - Canonical name of the container the principal was removed from.
 * @param transaction - Optional Sequelize transaction to execute all deletions atomically.
 * @returns A promise resolving to `true` if the `Principal` row itself was deleted, or `false` if preserved.
 *
 * @example
 * ```ts
 * const principalDeleted = await cleanupPrincipalAfterGrantRemoval(principalId, "dev-pc", t);
 * ```
 */
export async function cleanupPrincipalAfterGrantRemoval(
  principalId: string,
  containerName: string,
  transaction?: Transaction,
): Promise<boolean> {
  await SessionCredential.destroy({
    where: {
      principalId,
      scopedContainerName: containerName,
    },
    transaction,
  });

  await ResourceLease.destroy({
    where: {
      containerName,
      holderPrincipalId: principalId,
    },
    transaction,
  });

  const principal = await Principal.findByPk(principalId, { transaction });
  if (!principal || principal.isSystemOwner) {
    return false;
  }

  const linkedAccounts =
    principal.uid !== null
      ? 1
      : await UserAccount.count({ where: { principalId }, transaction });
  if (linkedAccounts > 0) {
    return false;
  }

  const remainingActiveGrants = await PcAccessGrant.count({
    where: { principalId, revokedAt: null },
    transaction,
  });
  if (remainingActiveGrants > 0) {
    return false;
  }

  // Standalone principal with no remaining active PC grants: remove all sessions, leases,
  // legacy revoked grants, and the Principal record itself.
  await SessionCredential.destroy({ where: { principalId }, transaction });
  await ResourceLease.destroy({ where: { holderPrincipalId: principalId }, transaction });
  await PcAccessGrant.destroy({ where: { principalId }, transaction });
  await principal.destroy({ transaction });
  return true;
}
