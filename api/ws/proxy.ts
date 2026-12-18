/**
 * WebSocket proxy for container terminal sessions.
 * Bridges client WebSocket connections to the ttyd service running inside each container.
 *
 * Usage: call `attachWsUpgrade(httpServer, wss)` once during server setup.
 */

import WebSocket, { WebSocketServer } from "ws";
import http from "http";
import { getContainerTermPort } from "../helpers/docker";
import { LOCALHOST } from "../config";
import { registerBroadcastClient } from "./broadcast";
import {
  getOwnerPrincipal,
  isAuthEnforced,
  principalHasPermission,
  resolveCanonicalContainerName,
  resolvePrincipalFromHeaders,
} from "../helpers/iamService";

/**
 * Proxies an inbound client WebSocket connection to a container's ttyd terminal WebSocket
 * (`ws://127.0.0.1:<termPort>/ws`), relaying text and binary frames bidirectionally and closing
 * the peer socket on disconnect or error.
 *
 * @param clientWs - Client-side WebSocket connection from the browser or CLI.
 * @param identifier - Canonical container name or short Docker ID whose terminal port will be queried.
 * @returns A promise that resolves once the target WebSocket handshake is initiated or handled on failure.
 */
async function handleWsConnection(
  clientWs: WebSocket,
  identifier: string,
): Promise<void> {
  console.log(`[ws] proxy connecting for container: ${identifier}`);
  let targetWs: WebSocket | null = null;

  try {
    const termPort = await getContainerTermPort(identifier);
    const targetUrl = `ws://${LOCALHOST}:${termPort}/ws`;
    targetWs = new WebSocket(targetUrl, ["tty"]);

    targetWs.on("open", () => {
      // Relay messages from client → target preserving binary vs text frames
      clientWs.on("message", (msg: WebSocket.RawData, isBinary: boolean) => {
        if (targetWs!.readyState === WebSocket.OPEN) {
          targetWs!.send(msg, { binary: isBinary });
        }
      });

      // Relay messages from target → client preserving binary vs text frames
      targetWs!.on("message", (msg: WebSocket.RawData, isBinary: boolean) => {
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(msg, { binary: isBinary });
        }
      });
    });

    targetWs.on("close", () => clientWs.close());
    targetWs.on("error", (err) => {
      console.error(`[ws] target error for ${identifier}:`, err.message);
      clientWs.close();
    });

    clientWs.on("close", () => targetWs?.close());
    clientWs.on("error", (err) => {
      console.error(`[ws] client error for ${identifier}:`, err.message);
      targetWs?.close();
    });
  } catch (err) {
    console.error(
      `[ws] proxy failed for ${identifier}:`,
      (err as Error).message,
    );
    clientWs.close();
  }
}

/**
 * Attaches an HTTP `upgrade` listener to an `http.Server` to authenticate and route WebSocket upgrades.
 * Upgrades `/api/events` to the event broadcast registry, upgrades `/api/container/:identifier/ssh`
 * (when the caller holds `pc:exec`) to the ttyd terminal proxy, and destroys all other sockets.
 *
 * @param server - Node.js HTTP server instance receiving WebSocket upgrade requests.
 * @param wss - Shared `WebSocketServer` used to complete accepted WebSocket upgrades.
 * @returns Nothing.
 *
 * @example
 * ```ts
 * const server = http.createServer(app);
 * const wss = new WebSocketServer({ noServer: true });
 * attachWsUpgrade(server, wss);
 * ```
 */
export function attachWsUpgrade(
  server: http.Server,
  wss: WebSocketServer,
): void {
  server.on("upgrade", async (request, socket, head) => {
    const url = new URL(
      request.url ?? "/",
      `http://${request.headers.host}`,
    );

    try {
      let principal = await resolvePrincipalFromHeaders(request);
      if (principal === "invalid") {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      if (!principal) {
        if (isAuthEnforced()) {
          socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
          socket.destroy();
          return;
        }
        principal = await getOwnerPrincipal();
      }

      // Broadcast event stream — connected clients receive scoped push events
      if (url.pathname === "/api/events") {
        wss.handleUpgrade(request, socket, head, (ws) => {
          registerBroadcastClient(ws, principal);
        });
        return;
      }

      // SSH / terminal proxy
      const match = url.pathname.match(
        /^\/api\/container\/([a-zA-Z0-9][a-zA-Z0-9_.-]*)\/ssh$/,
      );
      if (!match) {
        socket.destroy();
        return;
      }

      const rawIdentifier = match[1];
      const canonicalName = await resolveCanonicalContainerName(rawIdentifier);
      const check = await principalHasPermission(principal, canonicalName, "pc:exec");
      if (!check.allowed) {
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        handleWsConnection(ws, canonicalName);
      });
    } catch {
      socket.destroy();
    }
  });
}
