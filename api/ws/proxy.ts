/**
 * WebSocket proxy for container terminal (`ssh`), desktop (`vnc`), and audio (`audio`) sessions.
 * Bridges client WebSocket connections to services running inside each container so browsers
 * work seamlessly over HTTPS and reverse proxies / Cloudflare Tunnels without direct port access.
 *
 * Usage: call `attachWsUpgrade(httpServer, wss)` once during server setup.
 */

import WebSocket, { WebSocketServer } from "ws";
import http from "http";
import {
  getContainerAudioPort,
  getContainerTermPort,
  getContainerVncPort,
} from "../helpers/docker";
import { LOCALHOST } from "../config";
import { registerBroadcastClient } from "./broadcast";
import {
  getOwnerPrincipal,
  isAuthEnforced,
  principalHasPermission,
  resolveCanonicalContainerName,
  resolvePrincipalFromHeaders,
} from "../helpers/iamService";

type ProxyKind = "ssh" | "vnc" | "audio";

/**
 * Closes a WebSocket safely if it is currently connecting or open.
 *
 * @param ws - WebSocket instance to close.
 * @returns Nothing.
 */
function safeClose(ws: WebSocket | null): void {
  if (!ws) return;
  if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
    ws.close();
  }
}

/**
 * Resolves the upstream container WebSocket URL and subprotocols for the given proxy stream kind.
 *
 * @param identifier - Canonical container name or short Docker ID.
 * @param kind - Stream type (`"ssh"`, `"vnc"`, or `"audio"`).
 * @returns Upstream WebSocket target URL and optional subprotocol list.
 */
async function resolveUpstreamTarget(
  identifier: string,
  kind: ProxyKind,
): Promise<{ targetUrl: string; protocols?: string[] }> {
  if (kind === "ssh") {
    const termPort = await getContainerTermPort(identifier);
    return { targetUrl: `ws://${LOCALHOST}:${termPort}/ws`, protocols: ["tty"] };
  }
  if (kind === "vnc") {
    const vncPort = await getContainerVncPort(identifier);
    return {
      targetUrl: `ws://${LOCALHOST}:${vncPort}/websockify`,
      protocols: ["binary"],
    };
  }
  const audioPort = await getContainerAudioPort(identifier);
  return { targetUrl: `ws://${LOCALHOST}:${audioPort}` };
}

/**
 * Proxies an inbound client WebSocket connection to a container's local service WebSocket
 * (`ssh` -> `ttyd`, `vnc` -> `websockify`, `audio` -> PCM stream), buffering early client frames
 * until the upstream handshake opens and relaying binary/text frames bidirectionally.
 *
 * @param clientWs - Client-side WebSocket connection from the browser or CLI.
 * @param identifier - Canonical container name or short Docker ID.
 * @param kind - Proxy stream kind (`"ssh"`, `"vnc"`, or `"audio"`).
 * @returns A promise that resolves once the target WebSocket handshake is initiated or handled on failure.
 */
async function handleWsConnection(
  clientWs: WebSocket,
  identifier: string,
  kind: ProxyKind,
): Promise<void> {
  console.log(`[ws] ${kind} proxy connecting for container: ${identifier}`);
  let targetWs: WebSocket | null = null;
  let clientClosed = false;
  const pendingClientFrames: Array<{ msg: WebSocket.RawData; isBinary: boolean }> = [];

  clientWs.on("message", (msg: WebSocket.RawData, isBinary: boolean) => {
    if (targetWs && targetWs.readyState === WebSocket.OPEN) {
      targetWs.send(msg, { binary: isBinary });
    } else if (!clientClosed) {
      pendingClientFrames.push({ msg, isBinary });
    }
  });

  clientWs.on("close", () => {
    clientClosed = true;
    pendingClientFrames.length = 0;
    safeClose(targetWs);
  });

  clientWs.on("error", (err) => {
    clientClosed = true;
    pendingClientFrames.length = 0;
    console.error(`[ws] ${kind} client error for ${identifier}:`, err.message);
    safeClose(targetWs);
  });

  try {
    const { targetUrl, protocols } = await resolveUpstreamTarget(identifier, kind);
    if (clientClosed) return;

    targetWs = protocols
      ? new WebSocket(targetUrl, protocols)
      : new WebSocket(targetUrl);

    targetWs.on("open", () => {
      if (clientClosed) {
        safeClose(targetWs);
        return;
      }
      while (pendingClientFrames.length > 0 && targetWs!.readyState === WebSocket.OPEN) {
        const frame = pendingClientFrames.shift()!;
        targetWs!.send(frame.msg, { binary: frame.isBinary });
      }
    });

    targetWs.on("message", (msg: WebSocket.RawData, isBinary: boolean) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(msg, { binary: isBinary });
      }
    });

    targetWs.on("close", () => safeClose(clientWs));
    targetWs.on("error", (err) => {
      console.error(`[ws] ${kind} target error for ${identifier}:`, err.message);
      safeClose(clientWs);
    });
  } catch (err) {
    console.error(
      `[ws] ${kind} proxy failed for ${identifier}:`,
      (err as Error).message,
    );
    safeClose(clientWs);
  }
}

/**
 * Attaches an HTTP `upgrade` listener to an `http.Server` to authenticate and route WebSocket upgrades.
 * Upgrades `/api/events` to the event broadcast registry, upgrades `/api/container/:identifier/ssh`
 * (`pc:exec`), `/api/container/:identifier/vnc` (`pc:view`), and `/api/container/:identifier/audio`
 * (`pc:view`) to the container proxy, and destroys all other sockets.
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

      // Container WebSocket proxies: terminal (ssh), desktop (vnc), audio
      const match = url.pathname.match(
        /^\/api\/container\/([a-zA-Z0-9][a-zA-Z0-9_.-]*)\/(ssh|vnc|audio)$/,
      );
      if (!match) {
        socket.destroy();
        return;
      }

      const rawIdentifier = match[1];
      const kind = match[2] as ProxyKind;
      const requiredPerm = kind === "ssh" ? "pc:exec" : "pc:view";

      const canonicalName = await resolveCanonicalContainerName(rawIdentifier);
      const check = await principalHasPermission(principal, canonicalName, requiredPerm);
      if (!check.allowed) {
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        handleWsConnection(ws, canonicalName, kind);
      });
    } catch {
      socket.destroy();
    }
  });
}
