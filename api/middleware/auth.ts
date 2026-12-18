/**
 * Authentication and per-PC RBAC middleware.
 *
 * Supports:
 *  - Scoped session keys (`Authorization: Bearer a2c_sess_...` or `x-api-key`)
 *  - Ed25519 public-key signed requests (`x-a2c-key-id`, `x-a2c-timestamp`, `x-a2c-nonce`, `x-a2c-signature`)
 *  - Bootstrap `local-owner` fallback when `A2COMPUTE_AUTH_MODE !== "enforced"` and no credentials are supplied
 *    (invalid/revoked/expired credentials are ALWAYS rejected with 401).
 */

import { Request, Response, NextFunction } from "express";
import type { PcPermission } from "../config";
import type { AuthenticatedPrincipal } from "../types";
import {
  canManageAccountResources,
  getOwnerPrincipal,
  isAuthEnforced,
  principalHasPermission,
  resolveCanonicalContainerName,
  resolvePrincipalFromHeaders,
} from "../helpers/iamService";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      principal?: AuthenticatedPrincipal;
      resolvedContainerName?: string;
      grantedOsUser?: string | null;
    }
  }
}

/**
 * Express middleware that authenticates the incoming request and attaches `req.principal`.
 * Rejects invalid, expired, or revoked credentials with HTTP 401, and falls back to the
 * local owner principal when authentication is not enforced and no credentials were provided.
 *
 * @param req - Incoming Express HTTP request.
 * @param res - Express HTTP response used to emit 401 or 500 errors on failure.
 * @param next - Express continuation callback invoked once `req.principal` is populated.
 * @returns A promise that resolves after calling `next()` or sending an error response.
 *
 * @example
 * ```ts
 * app.use("/api", authenticate);
 * ```
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const resolved = await resolvePrincipalFromHeaders(req);
    if (resolved === "invalid") {
      res.status(401).json({
        success: false,
        error: "Invalid, expired, or revoked API credentials.",
      });
      return;
    }

    if (resolved) {
      req.principal = resolved;
      next();
      return;
    }

    if (isAuthEnforced()) {
      res.status(401).json({
        success: false,
        error: "Authentication required. Supply a login session, API key, or signed public-key headers.",
      });
      return;
    }

    req.principal = await getOwnerPrincipal();
    next();
  } catch (err) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
}

/**
 * Express middleware that ensures the authenticated caller belongs to a registered user account
 * (`req.principal.uid` is set), responding with HTTP 403 otherwise.
 *
 * @param req - Incoming Express HTTP request with `req.principal` attached by {@link authenticate}.
 * @param res - Express HTTP response used to send a 403 error if the caller is not a registered account holder.
 * @param next - Express continuation callback invoked when the check passes.
 * @returns Nothing.
 *
 * @example
 * ```ts
 * router.get("/profile", authenticate, requireAccountHolder, handleGetProfile);
 * ```
 */
export function requireAccountHolder(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.principal?.uid) {
    res.status(403).json({
      success: false,
      error: "Forbidden: Sign in with a registered user account to access this resource.",
    });
    return;
  }
  next();
}

/**
 * Express middleware that ensures the caller is allowed to create or manage fleet resources
 * (registered user accounts or the system owner). Invited collaborator-only principals receive HTTP 403.
 *
 * @param req - Incoming Express HTTP request with `req.principal` attached by {@link authenticate}.
 * @param res - Express HTTP response used to send a 403 error if the caller cannot manage resources.
 * @param next - Express continuation callback invoked when the check passes.
 * @returns Nothing.
 *
 * @example
 * ```ts
 * router.post("/containers", authenticate, requireResourceCreator, handleCreateContainer);
 * ```
 */
export function requireResourceCreator(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!canManageAccountResources(req.principal)) {
    res.status(403).json({
      success: false,
      error: "Forbidden: Invited collaborator accounts cannot create or manage fleet resources.",
    });
    return;
  }
  next();
}

/**
 * Creates an Express middleware that enforces the caller holds the required per-PC permission `scope`
 * on the target container (`req.params.identifier` or `req.params.id`). On success, populates
 * `req.resolvedContainerName` and `req.grantedOsUser`.
 *
 * @param scope - Granular PC permission required to access the route (e.g., `"pc:exec"` or `"pc:gui"`).
 * @returns An async Express middleware function that verifies the permission or sends 400/401/403/500.
 *
 * @example
 * ```ts
 * router.post("/container/:identifier/exec", authenticate, requirePermission("pc:exec"), handleExec);
 * ```
 */
export function requirePermission(scope: PcPermission) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.principal) {
        res.status(401).json({ success: false, error: "Unauthorized." });
        return;
      }

      const rawId = String(
        req.params["identifier"] ?? req.params["id"] ?? "",
      ).trim();
      if (!rawId) {
        res.status(400).json({
          success: false,
          error: "Target container identifier is required.",
        });
        return;
      }

      const containerName = await resolveCanonicalContainerName(rawId);
      const check = await principalHasPermission(
        req.principal,
        containerName,
        scope,
      );
      if (!check.allowed) {
        res.status(403).json({
          success: false,
          error: `Forbidden: "${req.principal.name}" lacks permission "${scope}" on "${containerName}".`,
        });
        return;
      }

      req.resolvedContainerName = containerName;
      req.grantedOsUser = check.osUser;
      next();
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  };
}
