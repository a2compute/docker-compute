/**
 * WebSocket broadcast module.
 * Maintains a set of connected event-stream clients and provides a broadcast helper.
 * Separate from the SSH proxy — clients subscribe via GET /api/events (ws:// upgrade).
 */

import WebSocket from "ws";
import type { AuthenticatedPrincipal } from "../types";
import { principalHasPermission } from "../helpers/iamService";

interface BroadcastClient {
  ws: WebSocket;
  principal: AuthenticatedPrincipal | null;
}

/** Active broadcast clients. Cleaned up automatically on close/error. */
const clients = new Set<BroadcastClient>();

/**
 * Registers a newly connected WebSocket client in the broadcast pool, sends an initial
 * `{ type: "connected" }` handshake, and unregisters the client automatically on close or error.
 *
 * @param ws - Newly upgraded WebSocket connection for the client.
 * @param principal - Authenticated principal associated with the socket, or `null` if unauthenticated.
 * @returns Nothing.
 *
 * @example
 * ```ts
 * wss.handleUpgrade(req, socket, head, (ws) => {
 *   registerBroadcastClient(ws, principal);
 * });
 * ```
 */
export function registerBroadcastClient(
  ws: WebSocket,
  principal: AuthenticatedPrincipal | null = null,
): void {
  const client: BroadcastClient = { ws, principal };
  clients.add(client);
  ws.on("close", () => clients.delete(client));
  ws.on("error", () => clients.delete(client));
  ws.send(JSON.stringify({ type: "connected" }));
}

/**
 * Determines whether an authenticated WebSocket principal is authorized to receive a broadcast
 * event of the given type and payload based on ownership, notification targeting, and per-PC RBAC.
 *
 * @param principal - Authenticated principal subscribed to the event stream, or `null`.
 * @param type - Namespaced event type string (e.g., `"container:started"`, `"notification:created"`).
 * @param data - Event payload object containing scoping metadata such as `uid`, `containerName`, or `recipientUid`.
 * @returns A promise resolving to `true` if the principal is authorized to receive the event, otherwise `false`.
 *
 * @example
 * ```ts
 * const allowed = await canReceiveEvent(principal, "container:started", { containerName: "dev-pc" });
 * ```
 */
export async function canReceiveEvent(
  principal: AuthenticatedPrincipal | null,
  type: string,
  data: Record<string, unknown>,
): Promise<boolean> {
  if (!principal) return false;

  // User notifications: strictly delivered only to the intended recipient
  if (type.startsWith("notification:")) {
    const recUid = typeof data.recipientUid === "number" ? data.recipientUid : null;
    const recPid =
      typeof data.recipientPrincipalId === "string" ? data.recipientPrincipalId : null;
    if (recUid !== null && principal.uid !== null && principal.uid === recUid) {
      return true;
    }
    return Boolean(recPid && recPid === principal.id);
  }

  if (principal.isSystemOwner) return true;

  // IAM updates: notify PC admins and the affected principal (e.g. on grant/revoke)
  if (type === "iam:updated") {
    const targetPid = typeof data.principalId === "string" ? data.principalId : null;
    if (targetPid && targetPid === principal.id) return true;
    const containerName =
      typeof data.containerName === "string" ? data.containerName : null;
    if (!containerName) return false;
    const perm = await principalHasPermission(principal, containerName, "pc:iam:admin");
    return perm.allowed;
  }

  // Workspace events: only emit to the owning user account
  if (type.startsWith("workspace:")) {
    const uid = typeof data.uid === "number" ? data.uid : null;
    if (uid && principal.uid && uid === principal.uid) return true;
    const ownerId =
      typeof data.ownerPrincipalId === "string" ? data.ownerPrincipalId : null;
    return Boolean(ownerId && ownerId === principal.id);
  }

  // Container-scoped events (containers, schedules, snapshots, collaborative locks)
  if (
    type.startsWith("container:") ||
    type.startsWith("schedule:") ||
    type.startsWith("snapshot:") ||
    type.startsWith("lock:")
  ) {
    const uid = typeof data.uid === "number" ? data.uid : null;
    if (uid && principal.uid && uid === principal.uid) return true;
    const ownerId =
      typeof data.ownerPrincipalId === "string" ? data.ownerPrincipalId : null;
    if (ownerId && ownerId === principal.id) return true;
    if (
      Array.isArray(data.recipientPrincipalIds) &&
      data.recipientPrincipalIds.includes(principal.id)
    ) {
      return true;
    }
    const pcName =
      typeof data.containerName === "string"
        ? data.containerName
        : typeof data.name === "string"
          ? data.name
          : null;
    if (!pcName) return false;
    const perm = await principalHasPermission(principal, pcName, "pc:view");
    return perm.allowed;
  }

  // Shared folder events: emit to share owner or collaborators on an affected container
  if (type.startsWith("share:")) {
    const uid = typeof data.uid === "number" ? data.uid : null;
    if (uid && principal.uid && uid === principal.uid) return true;
    const ownerId =
      typeof data.ownerPrincipalId === "string" ? data.ownerPrincipalId : null;
    if (ownerId && ownerId === principal.id) return true;
    const pcName =
      typeof data.containerName === "string" ? data.containerName : null;
    if (!pcName) return false;
    const perm = await principalHasPermission(principal, pcName, "pc:view");
    return perm.allowed;
  }

  return false;
}

/**
 * Sends a typed JSON event to all open broadcast clients authorized to view it.
 * Strips internal `recipientPrincipalIds` metadata before serializing and prunes closed sockets.
 *
 * @param type - Namespaced event type string (e.g., `"container:created"`, `"workspace:deleted"`).
 * @param data - Event payload object to authorize and serialize to JSON.
 * @returns Nothing.
 *
 * @example
 * ```ts
 * broadcast("container:started", { containerName: "dev-pc", uid: 42 });
 * ```
 */
export function broadcast(type: string, data: object): void {
  const payload = data as Record<string, unknown>;
  const { recipientPrincipalIds: _internalRecipients, ...wireData } = payload;
  const msg = JSON.stringify({ type, data: wireData });

  for (const client of clients) {
    if (client.ws.readyState !== WebSocket.OPEN) {
      clients.delete(client);
      continue;
    }
    if (client.principal?.isSystemOwner && !type.startsWith("notification:")) {
      client.ws.send(msg);
      continue;
    }
    void canReceiveEvent(client.principal, type, payload).then((allowed) => {
      if (allowed && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(msg);
      }
    });
  }
}
