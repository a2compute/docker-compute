/**
 * Direct Registered-User PC Invitations & Real-Time Notification Inbox routes.
 *
 * Routes:
 *   GET    /api/container/:identifier/user-invites
 *   POST   /api/container/:identifier/user-invites
 *   DELETE /api/container/:identifier/user-invites/:inviteId
 *   GET    /api/notifications
 *   POST   /api/notifications/read-all
 *   POST   /api/notifications/:id/read
 *   POST   /api/notifications/:id/accept
 *   POST   /api/notifications/:id/reject
 */

import { Router, Request, Response } from "express";
import { Op } from "sequelize";
import { validateIdentifier, type PcRole } from "../config";
import {
  Container,
  Notification,
  PcAccessGrant,
  Principal,
  UserAccount,
} from "../db/models";
import { authenticate, requirePermission } from "../middleware/auth";
import {
  ensureContainerOsUser,
  parseGrantPermissions,
  resolvePcOwnerUid,
  resolveRolePermissions,
} from "../helpers/iamService";
import { broadcast } from "../ws/broadcast";
import type { AuthenticatedPrincipal } from "../types";

const router = Router();

/**
 * Sends a standardized JSON error response for notification and user-invite route failures.
 *
 * @param res - Express response object used to write the JSON error payload.
 * @param err - Caught error value, optionally carrying an HTTP `status` code.
 * @returns Nothing; writes `{ success: false, error }` to `res`.
 */
function sendErr(res: Response, err: unknown): void {
  const e = err as Error & { status?: number };
  res.status(e.status ?? 500).json({
    success: false,
    error: e.message || "Notification operation failed.",
  });
}

/**
 * Serializes a `Notification` model row into its public JSON representation,
 * enriched with optional sender profile metadata from `UserAccount`.
 *
 * @param n - `Notification` database row to serialize.
 * @param senderAccount - Optional `UserAccount` record for the notification sender.
 * @returns Plain JSON-ready notification object including sender details, parsed permissions, and ISO timestamps.
 * @example
 * ```ts
 * const dto = serializeNotification(notifRow, senderAccountRow);
 * ```
 */
export function serializeNotification(
  n: Notification,
  senderAccount?: UserAccount | null,
) {
  const isSystem =
    n.type === "system" || (!n.senderUid && !n.senderPrincipalId);
  return {
    id: n.id,
    recipientUid: n.recipientUid,
    recipientPrincipalId: n.recipientPrincipalId,
    senderUid: n.senderUid,
    senderPrincipalId: n.senderPrincipalId,
    senderName: n.senderName,
    senderUsername: senderAccount?.username ?? null,
    senderDisplayName: senderAccount?.displayName ?? n.senderName,
    senderEmail: senderAccount?.email ?? null,
    senderAvatarUrl: senderAccount?.avatarUrl ?? null,
    isSystem,
    type: n.type,
    title: n.title,
    message: n.message,
    containerName: n.containerName,
    containerId: n.containerId,
    role: n.role,
    permissions: n.permissions ? parseGrantPermissions(n.permissions) : [],
    osUser: n.osUser,
    createOsUser: n.createOsUser,
    status: n.status,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    respondedAt: n.respondedAt ? n.respondedAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  };
}

/**
 * Batch-resolves sender `UserAccount` records (avatar, username, displayName, email)
 * for a list of notifications in a single query and serializes every row.
 *
 * @param rows - Array of `Notification` database rows to enrich and serialize.
 * @returns Promise resolving to an array of serialized notification objects in the same order as `rows`.
 */
async function serializeNotificationsWithSenders(rows: Notification[]) {
  if (rows.length === 0) return [];
  const senderUids = [
    ...new Set(rows.map((r) => r.senderUid).filter((v): v is number => v !== null)),
  ];
  const senderPrincipalIds = [
    ...new Set(
      rows
        .map((r) => r.senderPrincipalId)
        .filter((v): v is string => Boolean(v)),
    ),
  ];

  const orClauses: Record<string, unknown>[] = [];
  if (senderUids.length > 0) orClauses.push({ id: senderUids });
  if (senderPrincipalIds.length > 0) orClauses.push({ principalId: senderPrincipalIds });

  const senderAccounts = orClauses.length
    ? await UserAccount.findAll({ where: { [Op.or]: orClauses } })
    : [];

  const byUid = new Map<number, UserAccount>();
  const byPrincipalId = new Map<string, UserAccount>();
  for (const acc of senderAccounts) {
    byUid.set(acc.id, acc);
    if (acc.principalId) byPrincipalId.set(acc.principalId, acc);
  }

  return rows.map((n) => {
    const senderAcc =
      (n.senderUid !== null ? byUid.get(n.senderUid) : undefined) ??
      (n.senderPrincipalId ? byPrincipalId.get(n.senderPrincipalId) : undefined) ??
      null;
    return serializeNotification(n, senderAcc);
  });
}

/**
 * Resolves the sender `UserAccount` for a single notification and returns its
 * serialized JSON representation.
 *
 * @param n - `Notification` database row to enrich and serialize.
 * @returns Promise resolving to the serialized notification object.
 */
async function serializeNotificationWithSender(n: Notification) {
  const [serialized] = await serializeNotificationsWithSenders([n]);
  return serialized!;
}

/**
 * Builds a Sequelize `where` clause matching notifications addressed to the
 * authenticated principal by either numeric user ID (`recipientUid`) or principal UUID.
 *
 * @param principal - Authenticated caller principal from `req.principal`.
 * @returns Sequelize filter object scoping notification queries to the caller's inbox.
 */
function recipientWhere(principal: AuthenticatedPrincipal) {
  if (principal.uid) {
    return {
      [Op.or]: [
        { recipientUid: principal.uid },
        { recipientPrincipalId: principal.id },
      ],
    };
  }
  return { recipientPrincipalId: principal.id };
}

// --- Per-PC Direct Registered-User Invites ---

/**
 * `GET /api/container/:identifier/user-invites`
 *
 * Lists all direct registered-user PC invitations sent for the target container,
 * enriched with recipient account details (`uid`, `username`, `email`, `displayName`).
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Response: `200 { success: true, containerName: string, userInvites: Array<SerializedNotification & { recipient: { uid, username, email, displayName } | null }> }`
 * or error JSON via `sendErr`.
 */
router.get(
  "/container/:identifier/user-invites",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    try {
      const rows = await Notification.findAll({
        where: { containerName, type: "pc_invite" },
        order: [["createdAt", "DESC"]],
      });

      const uids = [...new Set(rows.map((r) => r.recipientUid))];
      const accounts = uids.length
        ? await UserAccount.findAll({ where: { id: uids } })
        : [];
      const accMap = new Map(accounts.map((a) => [a.id, a]));

      res.json({
        success: true,
        containerName,
        userInvites: rows.map((n) => {
          const acc = accMap.get(n.recipientUid);
          return {
            ...serializeNotification(n),
            recipient: acc
              ? {
                  uid: acc.id,
                  username: acc.username,
                  email: acc.email,
                  displayName: acc.displayName,
                }
              : null,
          };
        }),
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/container/:identifier/user-invites`
 *
 * Looks up a registered user by username or email, creates a pending `pc_invite`
 * notification with the requested role/permissions, and broadcasts `notification:created`
 * and `iam:updated` WebSocket events.
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params: `identifier` — container name, UUID, or Docker ID.
 * Body: `{ identifier?: string, usernameOrEmail?: string, role?: PcRole, permissions?: string[], osUser?: string, createOsUser?: boolean }`.
 * Response: `201 { success: true, message: string, invite: SerializedNotification & { recipient } }`,
 * `400`, `403`, `404`, `409`, or error JSON via `sendErr`.
 */
router.post(
  "/container/:identifier/user-invites",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const routeIdentifier = String(req.params["identifier"]);
    if (!validateIdentifier(routeIdentifier, res)) return;
    const containerName = req.resolvedContainerName!;

    const {
      identifier,
      usernameOrEmail,
      role = "contributor",
      permissions,
      osUser,
      createOsUser = false,
    } = (req.body ?? {}) as {
      identifier?: string;
      usernameOrEmail?: string;
      role?: PcRole;
      permissions?: string[];
      osUser?: string;
      createOsUser?: boolean;
    };

    const cleanTarget = String(identifier ?? usernameOrEmail ?? "")
      .trim()
      .toLowerCase();

    if (!cleanTarget) {
      res.status(400).json({
        success: false,
        error: "Username or email is required.",
      });
      return;
    }

    try {
      const resolvedPerms = resolveRolePermissions(role, permissions);

      const account = await UserAccount.findOne({
        where: {
          [Op.or]: [{ username: cleanTarget }, { email: cleanTarget }],
        },
      });
      if (!account) {
        res.status(404).json({
          success: false,
          error: `No registered user found matching "${cleanTarget}".`,
        });
        return;
      }

      let targetPrincipal = account.principalId
        ? await Principal.findByPk(account.principalId)
        : await Principal.findOne({ where: { uid: account.id } });

      if (!targetPrincipal) {
        targetPrincipal = await Principal.create({
          name: account.username,
          kind: "user",
          isSystemOwner: false,
          status: "active",
          uid: account.id,
        });
        await account.update({ principalId: targetPrincipal.id });
      } else if (targetPrincipal.status !== "active") {
        res.status(403).json({
          success: false,
          error: `User "${account.username}" is currently disabled.`,
        });
        return;
      }

      const container = await Container.findOne({ where: { name: containerName } });
      if (
        (container?.uid && container.uid === account.id) ||
        (container?.ownerPrincipalId &&
          container.ownerPrincipalId === targetPrincipal.id)
      ) {
        res.status(400).json({
          success: false,
          error: `"${account.username}" is already the owner of "${containerName}".`,
        });
        return;
      }

      const existingGrant = await PcAccessGrant.findOne({
        where: {
          containerName,
          principalId: targetPrincipal.id,
          revokedAt: null,
        },
      });
      if (existingGrant) {
        res.status(409).json({
          success: false,
          error: `"${account.username}" already has active access to "${containerName}".`,
        });
        return;
      }

      const existingPending = await Notification.findOne({
        where: {
          containerName,
          recipientUid: account.id,
          type: "pc_invite",
          status: "pending",
        },
      });
      if (existingPending) {
        res.status(409).json({
          success: false,
          error: `A pending invitation has already been sent to "${account.username}".`,
        });
        return;
      }

      const senderName =
        req.principal?.displayName || req.principal?.name || "Owner";

      const notif = await Notification.create({
        recipientUid: account.id,
        recipientPrincipalId: targetPrincipal.id,
        senderUid: req.principal?.uid ?? null,
        senderPrincipalId: req.principal?.id ?? null,
        senderName,
        type: "pc_invite",
        title: `Access invite to "${containerName}"`,
        message: `${senderName} invited you to "${containerName}" with ${role} privileges.`,
        containerName,
        containerId: container?.uuid ?? containerName,
        role,
        permissions: JSON.stringify(resolvedPerms),
        osUser: osUser?.trim() || null,
        createOsUser: Boolean(createOsUser),
        status: "pending",
      });

      const serialized = await serializeNotificationWithSender(notif);
      broadcast("notification:created", serialized);
      broadcast("iam:updated", { containerName });

      res.status(201).json({
        success: true,
        message: `Invitation sent to "${account.username}" (${account.email}).`,
        invite: {
          ...serialized,
          recipient: {
            uid: account.id,
            username: account.username,
            email: account.email,
            displayName: account.displayName,
          },
        },
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `DELETE /api/container/:identifier/user-invites/:inviteId`
 *
 * Cancels a pending direct user invitation (marking it `"cancelled"` and broadcasting
 * `notification:updated`) or destroys a non-pending invite record, then broadcasts `iam:updated`.
 *
 * Auth: `authenticate`, `requirePermission("pc:iam:admin")`.
 * Path params:
 * - `identifier` — container name, UUID, or Docker ID.
 * - `inviteId` — notification/invite UUID.
 * Response: `200 { success: true, message: "Invitation cancelled." }`,
 * `404 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.delete(
  "/container/:identifier/user-invites/:inviteId",
  authenticate,
  requirePermission("pc:iam:admin"),
  async (req: Request, res: Response): Promise<void> => {
    const containerName = req.resolvedContainerName!;
    const inviteId = String(req.params["inviteId"]);

    try {
      const notif = await Notification.findOne({
        where: { id: inviteId, containerName, type: "pc_invite" },
      });
      if (!notif) {
        res.status(404).json({ success: false, error: "User invitation not found." });
        return;
      }

      if (notif.status === "pending") {
        await notif.update({ status: "cancelled", respondedAt: new Date() });
        broadcast("notification:updated", await serializeNotificationWithSender(notif));
      } else {
        await notif.destroy();
      }

      broadcast("iam:updated", { containerName });
      res.json({ success: true, message: "Invitation cancelled." });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

// --- Current User Notification Inbox ---

/**
 * `GET /api/notifications`
 *
 * Returns up to 100 most recent notifications for the authenticated user along
 * with the current unread count and resolved sender profiles.
 *
 * Auth: `authenticate`.
 * Response: `200 { success: true, notifications: SerializedNotification[], unreadCount: number }`
 * or error JSON via `sendErr`.
 */
router.get(
  "/notifications",
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const rows = await Notification.findAll({
        where: recipientWhere(req.principal!),
        order: [["createdAt", "DESC"]],
        limit: 100,
      });
      const notifications = await serializeNotificationsWithSenders(rows);
      const unreadCount = rows.filter((n) => !n.readAt).length;
      res.json({
        success: true,
        notifications,
        unreadCount,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/notifications/read-all`
 *
 * Marks all unread notifications in the authenticated caller's inbox as read.
 *
 * Auth: `authenticate`.
 * Response: `200 { success: true }` or error JSON via `sendErr`.
 */
router.post(
  "/notifications/read-all",
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const now = new Date();
      await Notification.update(
        { readAt: now },
        {
          where: {
            ...recipientWhere(req.principal!),
            readAt: null,
          },
        },
      );
      res.json({ success: true });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/notifications/:id/read`
 *
 * Marks a single notification owned by the authenticated caller as read.
 *
 * Auth: `authenticate`.
 * Path params: `id` — notification UUID.
 * Response: `200 { success: true, notification: SerializedNotification }`,
 * `404 { success: false, error: string }`, or error JSON via `sendErr`.
 */
router.post(
  "/notifications/:id/read",
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params["id"]);
    try {
      const notif = await Notification.findOne({
        where: { id, ...recipientWhere(req.principal!) },
      });
      if (!notif) {
        res.status(404).json({ success: false, error: "Notification not found." });
        return;
      }
      if (!notif.readAt) {
        await notif.update({ readAt: new Date() });
      }
      res.json({
        success: true,
        notification: await serializeNotificationWithSender(notif),
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/notifications/:id/accept`
 *
 * Accepts a pending `pc_invite` notification for the authenticated recipient,
 * optionally provisions the container OS user, creates or reactivates the
 * `PcAccessGrant`, notifies the sender via a `pc_invite_response` notification,
 * and broadcasts `notification:updated`, `notification:created`, and `iam:updated`.
 *
 * Auth: `authenticate`.
 * Path params: `id` — notification UUID.
 * Response: `200 { success: true, message: string, notification: SerializedNotification, grant: { containerName, containerId, role, permissions, osUser } }`,
 * `400`, `404`, `409`, or error JSON via `sendErr`.
 */
router.post(
  "/notifications/:id/accept",
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params["id"]);
    try {
      const notif = await Notification.findOne({
        where: { id, ...recipientWhere(req.principal!) },
      });
      if (!notif) {
        res.status(404).json({ success: false, error: "Invitation not found." });
        return;
      }
      if (notif.type !== "pc_invite" || !notif.containerName) {
        res.status(400).json({ success: false, error: "Notification is not a PC invite." });
        return;
      }
      if (notif.status !== "pending") {
        res.status(409).json({
          success: false,
          error: `Invitation has already been ${notif.status}.`,
        });
        return;
      }

      const container = await Container.findOne({
        where: { name: notif.containerName },
      });
      if (!container) {
        await notif.update({
          status: "cancelled",
          readAt: notif.readAt ?? new Date(),
          respondedAt: new Date(),
        });
        broadcast("notification:updated", await serializeNotificationWithSender(notif));
        res.status(404).json({
          success: false,
          error: `PC "${notif.containerName}" no longer exists.`,
        });
        return;
      }

      let osUser = notif.osUser;
      if (!osUser && notif.createOsUser) {
        osUser = `agent_${req.principal!.name
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, "")
          .slice(0, 20)}`;
      }
      if (osUser && osUser !== "root") {
        await ensureContainerOsUser(notif.containerName, osUser).catch((err) => {
          console.warn(`[iam] OS user provision warning: ${(err as Error).message}`);
        });
      }

      const pcOwnerUid = await resolvePcOwnerUid(notif.containerName);
      const role = notif.role ?? "contributor";
      const permissionsJson = notif.permissions ?? "[]";

      const existingGrant = await PcAccessGrant.findOne({
        where: {
          containerName: notif.containerName,
          principalId: req.principal!.id,
        },
      });

      if (existingGrant) {
        await existingGrant.update({
          role,
          permissions: permissionsJson,
          osUser,
          grantedBy: notif.senderName,
          revokedAt: null,
          inviteId: null,
          ...(pcOwnerUid && !existingGrant.uid ? { uid: pcOwnerUid } : {}),
        });
      } else {
        await PcAccessGrant.create({
          containerName: notif.containerName,
          principalId: req.principal!.id,
          role,
          permissions: permissionsJson,
          osUser,
          grantedBy: notif.senderName,
          inviteId: null,
          uid: pcOwnerUid,
        });
      }

      // update the notification
      const now = new Date();
      await notif.update({
        status: "accepted",
        readAt: notif.readAt ?? now,
        respondedAt: now,
      });

      const updatedNotif = await serializeNotificationWithSender(notif);
      broadcast("notification:updated", updatedNotif);
      broadcast("iam:updated", {
        containerName: notif.containerName,
        principalId: req.principal!.id,
      });

      // Notify the sender if they have a registered account
      if (notif.senderUid && notif.senderPrincipalId) {
        const actorName = req.principal!.displayName || req.principal!.name;
        const ack = await Notification.create({
          recipientUid: notif.senderUid,
          recipientPrincipalId: notif.senderPrincipalId,
          senderUid: req.principal!.uid ?? null,
          senderPrincipalId: req.principal!.id,
          senderName: actorName,
          type: "pc_invite_response",
          title: `Invitation accepted`,
          message: `${actorName} accepted your invitation to "${notif.containerName}".`,
          containerName: notif.containerName,
          containerId: container.uuid,
          role,
          permissions: permissionsJson,
          status: "info",
        });
        broadcast("notification:created", await serializeNotificationWithSender(ack));
      }

      res.json({
        success: true,
        message: `Accepted invitation to "${notif.containerName}".`,
        notification: updatedNotif,
        grant: {
          containerName: notif.containerName,
          containerId: container.uuid,
          role,
          permissions: parseGrantPermissions(permissionsJson),
          osUser,
        },
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

/**
 * `POST /api/notifications/:id/reject`
 *
 * Declines a pending `pc_invite` notification for the authenticated recipient,
 * notifies the sender via a `pc_invite_response` notification, and broadcasts
 * `notification:updated`, `notification:created`, and `iam:updated`.
 *
 * Auth: `authenticate`.
 * Path params: `id` — notification UUID.
 * Response: `200 { success: true, message: string, notification: SerializedNotification }`,
 * `400`, `404`, `409`, or error JSON via `sendErr`.
 */
router.post(
  "/notifications/:id/reject",
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params["id"]);
    try {
      const notif = await Notification.findOne({
        where: { id, ...recipientWhere(req.principal!) },
      });
      if (!notif) {
        res.status(404).json({ success: false, error: "Invitation not found." });
        return;
      }
      if (notif.type !== "pc_invite") {
        res.status(400).json({ success: false, error: "Notification is not a PC invite." });
        return;
      }
      if (notif.status !== "pending") {
        res.status(409).json({
          success: false,
          error: `Invitation has already been ${notif.status}.`,
        });
        return;
      }

      const now = new Date();
      await notif.update({
        status: "rejected",
        readAt: notif.readAt ?? now,
        respondedAt: now,
      });

      const updatedNotif = await serializeNotificationWithSender(notif);
      broadcast("notification:updated", updatedNotif);
      if (notif.containerName) {
        broadcast("iam:updated", { containerName: notif.containerName });
      }

      if (notif.senderUid && notif.senderPrincipalId) {
        const actorName = req.principal!.displayName || req.principal!.name;
        const ack = await Notification.create({
          recipientUid: notif.senderUid,
          recipientPrincipalId: notif.senderPrincipalId,
          senderUid: req.principal!.uid ?? null,
          senderPrincipalId: req.principal!.id,
          senderName: actorName,
          type: "pc_invite_response",
          title: `Invitation declined`,
          message: `${actorName} declined your invitation to "${notif.containerName}".`,
          containerName: notif.containerName,
          containerId: notif.containerId,
          role: notif.role,
          status: "info",
        });
        broadcast("notification:created", await serializeNotificationWithSender(ack));
      }

      res.json({
        success: true,
        message: `Rejected invitation to "${notif.containerName}".`,
        notification: updatedNotif,
      });
    } catch (err) {
      sendErr(res, err);
    }
  },
);

export default router;
