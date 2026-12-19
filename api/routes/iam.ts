/**
 * Identity & Access Management (IAM), Invite Links, and Key Auth routes.
 *
 * Routes:
 *   GET    /api/auth/whoami
 *   POST   /api/auth/challenge
 *   POST   /api/auth/verify
 *   GET    /api/invites/:token
 *   POST   /api/invites/:token/accept
 *   GET    /api/container/:identifier/access
 *   POST   /api/container/:identifier/access
 *   PATCH  /api/container/:identifier/access/:principalId
 *   DELETE /api/container/:identifier/access/:principalId
 *   GET    /api/container/:identifier/invites
 *   POST   /api/container/:identifier/invites
 *   DELETE /api/container/:identifier/invites/:inviteId
 */

import crypto from "crypto";
import { Router, Request, Response } from "express";
import { Op } from "sequelize";
import {
  ALL_PC_PERMISSIONS,
  ROLE_PERMISSION_MAP,
  SLUG_REGEX,
  validateIdentifier,
  type PcRole,
} from "../config";
import { sequelize } from "../db";
import {
  Container,
  PcAccessGrant,
  PcInvite,
  Principal,
  SessionCredential,
} from "../db/models";
import { authenticate, requirePermission } from "../middleware/auth";
import {
  cleanupPrincipalAfterGrantRemoval,
  createAuthChallenge,
  ensureContainerOsUser,
  generateInviteToken,
  generateSessionToken,
  getGrantForPrincipal,
  ownsResource,
  parseGrantPermissions,
  resolveCanonicalContainerName,
  resolvePcOwnerUid,
  resolvePrincipalFromHeaders,
  resolveRolePermissions,
  sha256Hex,
  verifyAuthChallenge,
} from "../helpers/iamService";
import { getUserProfile } from "../helpers/accountService";
import { broadcast } from "../ws/broadcast";
import type { PrincipalKind } from "../types";

const router = Router();

// Simple in-memory rate limit for public invite-accept & auth challenge endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Checks and increments an in-memory 1-minute sliding-window rate-limit counter
 * for public IAM endpoints such as invite acceptance and Ed25519 challenge auth.
 *
 * @param key - Bucket identifier (for example, `"chal:<ip>"` or `"inv:<ip>"`).
 * @param maxPerMin - Maximum allowed requests per 60-second window (defaults to `30`).
 * @returns `true` if the request is within the limit; `false` if the limit has been exceeded.
 * @example
 * ```ts
 * if (!checkRateLimit(`inv:${req.ip}`, 20)) {
 *   res.status(429).json({ success: false, error: "Too many invite attempts." });
 * }
 * ```
 */
function checkRateLimit(key: string, maxPerMin = 30): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= maxPerMin) return false;
  bucket.count++;
  return true;
}

/**
 * Sends a standardized JSON error response for IAM and invite route failures.
 *
 * @param res - Express response object used to write the JSON error payload.
 * @param err - Caught error value, optionally carrying an HTTP `status` code.
 * @returns Nothing; writes `{ success: false, error }` to `res`.
 */
function sendErr(res: Response, err: unknown): void {
  const e = err as Error & { status?: number };
  res.status(e.status ?? 500).json({
    success: false,
    error: e.message || "IAM operation failed.",
  });
}

// --- Auth & Identity ---

/**
 * `GET /api/auth/whoami`
 *
 * Returns the authenticated principal, optional linked `UserAccount` profile,
 * optional resolved grant for a specific container, and the global permission/role catalog.
 *
 * Auth: `authenticate`.
 * Query params: `pc` (optional string) — container name/UUID to inspect the caller's effective grant for.
 * Response: `200 { success: true, principal, user, grant, availablePermissions, roles }`
 * or error JSON via `sendErr`.
 */
router.get(
  "/auth/whoami",
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const principal = req.principal!;
      const pcQuery = req.query.pc ? String(req.query.pc) : null;
      let grant = null;
      if (pcQuery) {
        const canonical = await resolveCanonicalContainerName(pcQuery);
        grant = await getGrantForPrincipal(principal, canonical);
      }
      const user = principal.uid
        ? await getUserProfile(principal.uid).catch(() => null)
        : null;
      res.json({
        success: true,
        principal,
        user,
        grant,
        availablePermissions: ALL_PC_PERMISSIONS,
        roles: ROLE_PERMISSION_MAP,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/auth/challenge`
 *
 * Issues a short-lived Ed25519 authentication challenge nonce for a registered principal.
 *
 * Auth: none (public, rate-limited per IP via `checkRateLimit`).
 * Body: `{ principal: string }` (principal name or ID).
 * Response: `200 { success: true, ...data }` (challenge ID, nonce, expiry),
 * `400`, `429`, or error JSON via `sendErr`.
 */
router.post("/auth/challenge", async (req: Request, res: Response): Promise<void> => {
  if (!checkRateLimit(`chal:${req.ip}`)) {
    res.status(429).json({ success: false, error: "Too many auth requests." });
    return;
  }
  const { principal } = (req.body ?? {}) as { principal?: string };
  if (!principal || typeof principal !== "string") {
    res.status(400).json({ success: false, error: "principal is required." });
    return;
  }
  try {
    const data = await createAuthChallenge(principal.trim());
    res.json({ success: true, ...data });
  } catch (err) {
    sendErr(res, err);
  }
});

/**
 * `POST /api/auth/verify`
 *
 * Verifies an Ed25519 signature over a previously issued challenge nonce and
 * returns a newly minted session key for the verified principal.
 *
 * Auth: none (public, rate-limited per IP via `checkRateLimit`).
 * Body: `{ challengeId: string, signature: string }`.
 * Response: `200 { success: true, ...result }` (session key and principal metadata),
 * `400`, `429`, or error JSON via `sendErr`.
 */
router.post("/auth/verify", async (req: Request, res: Response): Promise<void> => {
  if (!checkRateLimit(`ver:${req.ip}`)) {
    res.status(429).json({ success: false, error: "Too many auth requests." });
    return;
  }
  const { challengeId, signature } = (req.body ?? {}) as {
    challengeId?: string;
    signature?: string;
  };
  if (!challengeId || !signature) {
    res.status(400).json({
      success: false,
      error: "challengeId and signature are required.",
    });
    return;
  }
  try {
    const result = await verifyAuthChallenge(challengeId, signature);
    res.json({ success: true, ...result });
  } catch (err) {
    sendErr(res, err);
  }
});

// --- Public Invite Inspection & Acceptance ---

/**
 * `GET /api/invites/:token`
 *
 * Returns non-sensitive metadata for an active PC invite token so the web UI or CLI
 * can preview the target container, role, permissions, remaining uses, and expiration.
 *
 * Auth: none (public).
 * Path params: `token` — raw invite token from the invite link.
 * Response: `200 { success: true, invite: { id, containerName, containerId, containerType, principalKind, role, permissions, osUser, createOsUser, remainingUses, expiresAt } }`,
 * `400`, `404`, `410`, or error JSON via `sendErr`.
 */
router.get("/invites/:token", async (req: Request, res: Response): Promise<void> => {
  const token = String(req.params["token"] ?? "").trim();
  if (!token) {
    res.status(400).json({ success: false, error: "Invite token is required." });
    return;
  }

  try {
    const invite = await PcInvite.findOne({
      where: { tokenHash: sha256Hex(token) },
    });
    if (!invite || invite.revokedAt) {
      res.status(404).json({ success: false, error: "Invite not found or revoked." });
      return;
    }
    if (invite.expiresAt.getTime() <= Date.now()) {
      res.status(410).json({ success: false, error: "Invite has expired." });
      return;
    }
    if (invite.useCount >= invite.maxUses) {
      res.status(410).json({
        success: false,
        error: "Invite has already reached its maximum uses.",
      });
      return;
    }

    const container = await Container.findOne({
      where: { name: invite.containerName },
    });

    res.json({
      success: true,
      invite: {
        id: invite.id,
        containerName: invite.containerName,
        containerId: container?.uuid ?? invite.containerName,
        containerType: container?.type ?? "desktop",
        principalKind: invite.principalKind,
        role: invite.role,
        permissions: parseGrantPermissions(invite.permissions),
        osUser: invite.osUser,
        createOsUser: invite.createOsUser,
        remainingUses: Math.max(0, invite.maxUses - invite.useCount),
        expiresAt: invite.expiresAt.toISOString(),
      },
    });
  } catch (err) {
    sendErr(res, err);
  }
});

/**
 * `POST /api/invites/:token/accept`
 *
 * Redeems an invite token atomically, optionally provisioning a container OS user
 * and attaching a `PcAccessGrant`. If the caller is already authenticated as a
 * registered account, the grant is linked directly to their account (`linkedToAccount: true`);
 * otherwise a standalone principal and 7-day scoped `sessionKey` (plus optional generated
 * Ed25519 key pair) are issued. Broadcasts `iam:updated`.
 *
 * Auth: optional account credentials (rate-limited to 20/min per IP via `checkRateLimit`).
 * Path params: `token` — raw invite token.
 * Body: `{ name?: string, kind?: "user" | "agent", publicKey?: string, generateKeyPair?: boolean }`.
 * Response:
 * - Linked account: `200 { success: true, linkedToAccount: true, authMethod, message, principal, grant }`
 * - Standalone: `200 { success: true, linkedToAccount: false, message, principal, grant, sessionKey, privateKey?, expiresAt }`
 * - Errors: `400`, `403`, `404`, `409`, `410`, `429`, or error JSON via `sendErr`.
 */
router.post(
  "/invites/:token/accept",
  async (req: Request, res: Response): Promise<void> => {
    if (!checkRateLimit(`inv:${req.ip}`, 20)) {
      res.status(429).json({ success: false, error: "Too many invite attempts." });
      return;
    }

    const token = String(req.params["token"] ?? "").trim();
    const { name, kind, publicKey, generateKeyPair } = (req.body ?? {}) as {
      name?: string;
      kind?: PrincipalKind;
      publicKey?: string;
      generateKeyPair?: boolean;
    };

    try {
      // Check if caller is already authenticated with a registered account (API key / account session)
      const caller = await resolvePrincipalFromHeaders(req);
      const authenticatedAccount =
        caller &&
        caller !== "invalid" &&
        caller.hasAccount &&
        !caller.scopedContainerName
          ? caller
          : null;

      const cleanName = (name ?? "").trim();
      if (!authenticatedAccount && (!cleanName || !SLUG_REGEX.test(cleanName))) {
        res.status(400).json({
          success: false,
          error: "Valid name (1-48 chars: alphanumeric, underscore, hyphen) is required.",
        });
        return;
      }

      const invite = await PcInvite.findOne({
        where: { tokenHash: sha256Hex(token) },
      });
      if (!invite || invite.revokedAt) {
        res.status(404).json({ success: false, error: "Invite not found or revoked." });
        return;
      }
      if (invite.expiresAt.getTime() <= Date.now()) {
        res.status(410).json({ success: false, error: "Invite has expired." });
        return;
      }
      if (invite.useCount >= invite.maxUses) {
        res.status(410).json({
          success: false,
          error: "Invite has already reached its maximum uses.",
        });
        return;
      }

      const container = await Container.findOne({
        where: { name: invite.containerName },
      });

      // Validate authenticated account ownership & active status BEFORE consuming invite use
      let accountPrincipal: Principal | null = null;
      if (authenticatedAccount) {
        if (ownsResource(authenticatedAccount, container?.ownerPrincipalId, container?.uid)) {
          res.status(400).json({
            success: false,
            error: `You already own "${invite.containerName}".`,
          });
          return;
        }
        accountPrincipal = await Principal.findByPk(authenticatedAccount.id);
        if (!accountPrincipal || accountPrincipal.status !== "active") {
          res.status(403).json({
            success: false,
            error: "Authenticated account principal is not active.",
          });
          return;
        }
      }

      let assignedPublicKey = publicKey?.trim() || null;
      let generatedPrivateKey: string | null = null;
      if (!authenticatedAccount && !assignedPublicKey && generateKeyPair) {
        const kp = crypto.generateKeyPairSync("ed25519", {
          publicKeyEncoding: { type: "spki", format: "pem" },
          privateKeyEncoding: { type: "pkcs8", format: "pem" },
        });
        assignedPublicKey = kp.publicKey;
        generatedPrivateKey = kp.privateKey;
      }

      // Validate PEM public key if supplied (before consuming invite use)
      if (assignedPublicKey) {
        try {
          crypto.createPublicKey(assignedPublicKey);
        } catch {
          res.status(400).json({
            success: false,
            error: "Invalid PEM public key format.",
          });
          return;
        }
      }

      // Atomic consumption guard
      const [updatedRows] = await PcInvite.update(
        { useCount: invite.useCount + 1 },
        {
          where: {
            id: invite.id,
            useCount: { [Op.lt]: invite.maxUses },
            revokedAt: null,
          },
        },
      );
      if (updatedRows === 0) {
        res.status(409).json({
          success: false,
          error: "Invite could not be claimed (concurrently used or revoked).",
        });
        return;
      }

      let principal: Principal;
      if (accountPrincipal) {
        principal = accountPrincipal;
        if (assignedPublicKey && !principal.publicKey) {
          await principal.update({ publicKey: assignedPublicKey });
        }
      } else {
        const resolvedKind: PrincipalKind =
          kind === "user" || kind === "agent" ? kind : invite.principalKind;

        const existing = await Principal.findOne({ where: { name: cleanName } });
        if (!existing) {
          principal = await Principal.create({
            name: cleanName,
            kind: resolvedKind,
            publicKey: assignedPublicKey,
            status: "active",
          });
        } else {
          if (existing.status !== "active") {
            res.status(403).json({
              success: false,
              error: `Principal "${cleanName}" is revoked.`,
            });
            return;
          }
          if (assignedPublicKey && !existing.publicKey) {
            await existing.update({ publicKey: assignedPublicKey });
          }
          principal = existing;
        }
      }

      let osUser = invite.osUser;
      if (!osUser && invite.createOsUser) {
        const osBase = (cleanName || principal.name)
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, "")
          .slice(0, 20);
        osUser = `agent_${osBase || "collab"}`;
      }
      if (osUser && osUser !== "root") {
        await ensureContainerOsUser(invite.containerName, osUser).catch((err) => {
          console.warn(`[iam] OS user provision warning: ${(err as Error).message}`);
        });
      }

      const pcOwnerUid = invite.uid ?? (await resolvePcOwnerUid(invite.containerName));
      const existingGrant = await PcAccessGrant.findOne({
        where: {
          containerName: invite.containerName,
          principalId: principal.id,
        },
      });
      if (existingGrant) {
        await existingGrant.update({
          role: invite.role,
          permissions: invite.permissions,
          osUser,
          grantedBy: invite.createdBy,
          revokedAt: null,
          inviteId: invite.id,
          ...(pcOwnerUid && !existingGrant.uid ? { uid: pcOwnerUid } : {}),
        });
      } else {
        await PcAccessGrant.create({
          containerName: invite.containerName,
          principalId: principal.id,
          role: invite.role,
          permissions: invite.permissions,
          osUser,
          grantedBy: invite.createdBy,
          inviteId: invite.id,
          uid: pcOwnerUid,
        });
      }

      broadcast("iam:updated", {
        containerName: invite.containerName,
        principalId: principal.id,
      });

      if (authenticatedAccount) {
        res.json({
          success: true,
          linkedToAccount: true,
          authMethod: authenticatedAccount.authMethod,
          message: `Added "${invite.containerName}" as a collab PC for ${principal.name} (${invite.role}). Your existing ${authenticatedAccount.authMethod} connection remains active.`,
          principal: {
            id: principal.id,
            name: principal.name,
            kind: principal.kind,
            publicKey: principal.publicKey,
          },
          grant: {
            containerName: invite.containerName,
            containerId: container?.uuid ?? invite.containerName,
            role: invite.role,
            permissions: parseGrantPermissions(invite.permissions),
            osUser,
          },
        });
        return;
      }

      const sessionKey = generateSessionToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await SessionCredential.create({
        principalId: principal.id,
        tokenHash: sha256Hex(sessionKey),
        label: `invite:${invite.containerName}`,
        scopedContainerName: invite.containerName,
        expiresAt,
      });

      res.json({
        success: true,
        linkedToAccount: false,
        message: `Access granted to "${invite.containerName}" for ${principal.name} (${invite.role}).`,
        principal: {
          id: principal.id,
          name: principal.name,
          kind: principal.kind,
          publicKey: principal.publicKey,
        },
        grant: {
          containerName: invite.containerName,
          containerId: container?.uuid ?? invite.containerName,
          role: invite.role,
          permissions: parseGrantPermissions(invite.permissions),
          osUser,
        },
        sessionKey,
        ...(generatedPrivateKey ? { privateKey: generatedPrivateKey } : {}),
        expiresAt: expiresAt.toISOString(),
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

// --- Per-PC Access Grants Management ---

/**
 * `GET /api/container/:identifier/access`
 *
 * Lists all active (non-revoked) principal access grants for the target container
 * along with the available permissions and role-permission mappings.
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, containerName: string, grants: Array<{ id, principalId, name, kind, hasPublicKey, role, permissions, osUser, grantedBy, expiresAt, createdAt }>, availablePermissions, roles }`
 * or error JSON via `sendErr`.
 */
router.get(
  "/container/:identifier/access",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    try {
      const grants = await PcAccessGrant.findAll({
        where: { containerName, revokedAt: null },
        order: [["createdAt", "ASC"]],
      });
      const principals = await Principal.findAll({
        where: { id: grants.map((g) => g.principalId) },
      });
      const pMap = new Map(principals.map((p) => [p.id, p]));

      const items = grants.map((g) => {
        const p = pMap.get(g.principalId);
        return {
          id: g.id,
          principalId: g.principalId,
          name: p?.name ?? "unknown",
          kind: p?.kind ?? "agent",
          hasPublicKey: Boolean(p?.publicKey),
          role: g.role,
          permissions: parseGrantPermissions(g.permissions),
          osUser: g.osUser,
          grantedBy: g.grantedBy,
          inviteId: g.inviteId,
          expiresAt: g.expiresAt?.toISOString() ?? null,
          createdAt: g.createdAt.toISOString(),
        };
      });

      res.json({
        success: true,
        containerName,
        grants: items,
        availablePermissions: ALL_PC_PERMISSIONS,
        roles: ROLE_PERMISSION_MAP,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/container/:identifier/access`
 *
 * Directly grants container access to a named principal (creating the principal,
 * provisioning an optional OS user, and optionally minting a scoped session key),
 * then broadcasts `iam:updated`.
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ name: string, kind?: "user" | "agent", role?: PcRole, permissions?: string[], publicKey?: string, osUser?: string, createOsUser?: boolean, issueSessionKey?: boolean }`.
 * Response: `200 { success: true, message: string, principal: { id, name, kind }, role, permissions, osUser, sessionKey? }`,
 * `400 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.post(
  "/container/:identifier/access",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    const {
      name,
      kind = "agent",
      role = "contributor",
      permissions,
      publicKey,
      osUser,
      createOsUser,
      issueSessionKey = true,
    } = (req.body ?? {}) as {
      name?: string;
      kind?: PrincipalKind;
      role?: PcRole;
      permissions?: string[];
      publicKey?: string;
      osUser?: string;
      createOsUser?: boolean;
      issueSessionKey?: boolean;
    };

    const cleanName = (name ?? "").trim();
    if (!cleanName || !SLUG_REGEX.test(cleanName)) {
      res.status(400).json({
        success: false,
        error: "Valid principal name (1-48 chars) is required.",
      });
      return;
    }

    try {
      const resolvedPerms = resolveRolePermissions(role, permissions);

      if (publicKey) {
        crypto.createPublicKey(publicKey.trim());
      }

      let principal = await Principal.findOne({ where: { name: cleanName } });
      if (!principal) {
        principal = await Principal.create({
          name: cleanName,
          kind: kind === "user" ? "user" : "agent",
          publicKey: publicKey?.trim() || null,
          status: "active",
        });
      } else if (publicKey && !principal.publicKey) {
        await principal.update({ publicKey: publicKey.trim() });
      }

      let resolvedOsUser = osUser?.trim() || null;
      if (!resolvedOsUser && createOsUser) {
        resolvedOsUser = `agent_${cleanName.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 20)}`;
      }
      if (resolvedOsUser && resolvedOsUser !== "root") {
        await ensureContainerOsUser(containerName, resolvedOsUser);
      }

      const pcOwnerUid = await resolvePcOwnerUid(containerName, req.principal?.uid ?? null);
      const existing = await PcAccessGrant.findOne({
        where: { containerName, principalId: principal.id },
      });
      if (existing) {
        await existing.update({
          role,
          permissions: JSON.stringify(resolvedPerms),
          osUser: resolvedOsUser,
          grantedBy: req.principal!.name,
          revokedAt: null,
          inviteId: null,
          ...(pcOwnerUid && !existing.uid ? { uid: pcOwnerUid } : {}),
        });
      } else {
        await PcAccessGrant.create({
          containerName,
          principalId: principal.id,
          role,
          permissions: JSON.stringify(resolvedPerms),
          osUser: resolvedOsUser,
          grantedBy: req.principal!.name,
          inviteId: null,
          uid: pcOwnerUid,
        });
      }

      let sessionKey: string | null = null;
      if (issueSessionKey) {
        sessionKey = generateSessionToken();
        await SessionCredential.create({
          principalId: principal.id,
          tokenHash: sha256Hex(sessionKey),
          label: `grant:${containerName}`,
          scopedContainerName: containerName,
        });
      }

      broadcast("iam:updated", { containerName, principalId: principal.id });

      res.json({
        success: true,
        message: `Access granted to "${principal.name}" on "${containerName}".`,
        principal: {
          id: principal.id,
          name: principal.name,
          kind: principal.kind,
        },
        role,
        permissions: resolvedPerms,
        osUser: resolvedOsUser,
        ...(sessionKey ? { sessionKey } : {}),
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `PATCH /api/container/:identifier/access/:principalId`
 *
 * Updates an active principal's role, explicit permission set, or container OS user
 * mapping on the target container and broadcasts `iam:updated`.
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `principalId` — principal UUID.
 * Body: `{ role?: PcRole, permissions?: string[], osUser?: string | null }`.
 * Response: `200 { success: true, message: "Permissions updated.", role, permissions, osUser }`,
 * `404 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.patch(
  "/container/:identifier/access/:principalId",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    const principalId = String(req.params["principalId"]);
    const { role, permissions, osUser } = (req.body ?? {}) as {
      role?: PcRole;
      permissions?: string[];
      osUser?: string | null;
    };

    try {
      const grant = await PcAccessGrant.findOne({
        where: { containerName, principalId, revokedAt: null },
      });
      if (!grant) {
        res.status(404).json({ success: false, error: "Access grant not found." });
        return;
      }

      const nextRole = role ?? grant.role;
      const nextPerms =
        role !== undefined || permissions !== undefined
          ? resolveRolePermissions(
              nextRole,
              permissions ?? parseGrantPermissions(grant.permissions),
            )
          : parseGrantPermissions(grant.permissions);

      let nextOsUser = grant.osUser;
      if (osUser !== undefined) {
        nextOsUser = osUser ? osUser.trim() : null;
        if (nextOsUser && nextOsUser !== "root") {
          await ensureContainerOsUser(containerName, nextOsUser);
        }
      }

      await grant.update({
        role: nextRole,
        permissions: JSON.stringify(nextPerms),
        osUser: nextOsUser,
      });

      broadcast("iam:updated", { containerName, principalId });

      res.json({
        success: true,
        message: "Permissions updated.",
        role: nextRole,
        permissions: nextPerms,
        osUser: nextOsUser,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `DELETE /api/container/:identifier/access/:principalId`
 *
 * Hard-deletes a member's `PcAccessGrant` and container-scoped sessions/leases for the
 * target container, and deletes the associated `Principal` when it is a standalone
 * collaborator identity with no remaining active grants, then broadcasts `iam:updated`.
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `principalId` — principal UUID.
 * Response: `200 { success: true, message: string, principalDeleted: boolean }`,
 * `404 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.delete(
  "/container/:identifier/access/:principalId",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    const principalId = String(req.params["principalId"]);

    try {
      const grant = await PcAccessGrant.findOne({
        where: { containerName, principalId },
      });
      if (!grant) {
        res.status(404).json({ success: false, error: "Access grant not found." });
        return;
      }

      const principalDeleted = await sequelize.transaction(async (t) => {
        await grant.destroy({ transaction: t });
        return cleanupPrincipalAfterGrantRemoval(principalId, containerName, t);
      });

      broadcast("iam:updated", { containerName, principalId });
      res.json({
        success: true,
        message: principalDeleted
          ? "Member and associated principal deleted."
          : "Member deleted.",
        principalDeleted,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

// --- Per-PC Invite Management ---

/**
 * `GET /api/container/:identifier/invites`
 *
 * Lists all active (non-revoked) invite links created for the target container.
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, containerName: string, invites: Array<{ id, containerName, principalKind, role, permissions, osUser, createOsUser, maxUses, useCount, expiresAt, createdBy, createdAt }> }`
 * or error JSON via `sendErr`.
 */
router.get(
  "/container/:identifier/invites",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    try {
      const invites = await PcInvite.findAll({
        where: { containerName, revokedAt: null },
        order: [["createdAt", "DESC"]],
      });
      res.json({
        success: true,
        containerName,
        invites: invites.map((inv) => ({
          id: inv.id,
          containerName: inv.containerName,
          principalKind: inv.principalKind,
          role: inv.role,
          permissions: parseGrantPermissions(inv.permissions),
          osUser: inv.osUser,
          createOsUser: inv.createOsUser,
          maxUses: inv.maxUses,
          useCount: inv.useCount,
          expiresAt: inv.expiresAt.toISOString(),
          createdBy: inv.createdBy,
          createdAt: inv.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/container/:identifier/invites`
 *
 * Creates a shareable invite link/token for the target container with the specified
 * role, permissions, OS user settings, max uses (`1`–`100`), and TTL (`1`–`720` hours),
 * returning the plaintext token once and broadcasting `iam:updated`.
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ kind?: "user" | "agent", role?: PcRole, permissions?: string[], osUser?: string, createOsUser?: boolean, maxUses?: number, expiresInHours?: number }`.
 * Response: `200 { success: true, message: string, invite: { id, token, inviteUrl, containerName, principalKind, role, permissions, maxUses, expiresAt } }`
 * or error JSON via `sendErr`.
 */
router.post(
  "/container/:identifier/invites",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const identifier = String(req.params["identifier"]);
    if (!validateIdentifier(identifier, res)) return;
    const containerName = req.resolvedContainerName!;

    const {
      kind = "agent",
      role = "contributor",
      permissions,
      osUser,
      createOsUser = false,
      maxUses = 1,
      expiresInHours = 24,
    } = (req.body ?? {}) as {
      kind?: PrincipalKind;
      role?: PcRole;
      permissions?: string[];
      osUser?: string;
      createOsUser?: boolean;
      maxUses?: number;
      expiresInHours?: number;
    };

    try {
      const resolvedPerms = resolveRolePermissions(role, permissions);
      const safeUses = Math.max(1, Math.min(100, Number(maxUses) || 1));
      const safeHours = Math.max(1, Math.min(24 * 30, Number(expiresInHours) || 24));
      const rawToken = generateInviteToken();
      const expiresAt = new Date(Date.now() + safeHours * 3600 * 1000);

      const invite = await PcInvite.create({
        tokenHash: sha256Hex(rawToken),
        containerName,
        principalKind: kind === "user" ? "user" : "agent",
        role,
        permissions: JSON.stringify(resolvedPerms),
        osUser: osUser?.trim() || null,
        createOsUser: Boolean(createOsUser),
        maxUses: safeUses,
        expiresAt,
        createdBy: req.principal!.name,
        uid: await resolvePcOwnerUid(containerName, req.principal?.uid ?? null),
      });

      const uiOrigin =
        String(req.headers.origin ?? "").trim() ||
        `http://${req.hostname || "localhost"}:3737`;
      const inviteUrl = `${uiOrigin.replace(/\/$/, "")}/invite/${rawToken}`;

      broadcast("iam:updated", { containerName });

      res.json({
        success: true,
        message: `Invite created for "${containerName}" (${role}).`,
        invite: {
          id: invite.id,
          token: rawToken,
          inviteUrl,
          containerName,
          principalKind: invite.principalKind,
          role,
          permissions: resolvedPerms,
          maxUses: safeUses,
          expiresAt: expiresAt.toISOString(),
        },
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `DELETE /api/container/:identifier/invites/:inviteId`
 *
 * Deletes an invite link along with all `PcAccessGrant` members created from that
 * invite, cleans up their container-scoped sessions/leases, deletes any standalone
 * `Principal` records associated with them, and broadcasts `iam:updated`.
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `inviteId` — `PcInvite` UUID.
 * Response: `200 { success: true, message: string, deletedGrantsCount: number, deletedPrincipalsCount: number, deletedPrincipalIds: string[] }`,
 * `404 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.delete(
  "/container/:identifier/invites/:inviteId",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    const inviteId = String(req.params["inviteId"]);

    try {
      const invite = await PcInvite.findOne({
        where: { id: inviteId, containerName },
      });
      if (!invite) {
        res.status(404).json({ success: false, error: "Invite not found." });
        return;
      }

      const { deletedGrantsCount, deletedPrincipalIds } = await sequelize.transaction(
        async (t) => {
          const grants = await PcAccessGrant.findAll({
            where: { containerName, inviteId: invite.id },
            transaction: t,
          });
          const principalIds = [...new Set(grants.map((g) => g.principalId))];

          if (grants.length > 0) {
            await PcAccessGrant.destroy({
              where: { containerName, inviteId: invite.id },
              transaction: t,
            });
          }

          const removedPrincipals: string[] = [];
          for (const pid of principalIds) {
            const deleted = await cleanupPrincipalAfterGrantRemoval(
              pid,
              containerName,
              t,
            );
            if (deleted) removedPrincipals.push(pid);
          }

          await invite.destroy({ transaction: t });

          return {
            deletedGrantsCount: grants.length,
            deletedPrincipalIds: removedPrincipals,
          };
        },
      );

      broadcast("iam:updated", { containerName, deletedPrincipalIds });
      res.json({
        success: true,
        message:
          deletedGrantsCount > 0
            ? `Invite deleted along with ${deletedGrantsCount} member${deletedGrantsCount === 1 ? "" : "s"} and ${deletedPrincipalIds.length} principal${deletedPrincipalIds.length === 1 ? "" : "s"}.`
            : "Invite deleted.",
        deletedGrantsCount,
        deletedPrincipalsCount: deletedPrincipalIds.length,
        deletedPrincipalIds,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

export default router;
