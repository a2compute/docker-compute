/**
 * WebSocket client for the vncAPI event stream.
 * Connects to /api/events and calls onMessage for each typed broadcast.
 * Reconnects automatically with linear backoff: 10s, 20s, 30s, …
 * Resets to 10s on a successful connection.
 */

import { resolveWsBase } from "./utils.js";
import { getBrowserSessionToken } from "./fleetApi.js";

let socket = null;
let retryDelay = 10000;
let retryTimer = null;
let messageHandler = null;
const extraListeners = new Set();
let active = false;

/**
 * Registers an additional listener for incoming WebSocket event-stream messages.
 *
 * @param {(msg: { type: string, data: any }) => void} listener - Callback invoked with each parsed JSON message.
 * @returns {() => boolean} Unsubscribe function that removes the listener.
 * @example
 * ```js
 * const unsubscribe = subscribeWs((msg) => {
 *   if (msg.type === "container:updated") console.log(msg.data);
 * });
 * // Later:
 * unsubscribe();
 * ```
 */
export function subscribeWs(listener) {
  extraListeners.add(listener);
  return () => extraListeners.delete(listener);
}

/**
 * Builds the authenticated WebSocket URL for the `/api/events` endpoint.
 *
 * @returns {string} Full `ws://` or `wss://` URL including the session token query parameter when available.
 */
function getWsUrl() {
  const token = getBrowserSessionToken();
  const base = `${resolveWsBase(null)}/api/events`;
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}

/**
 * Instantiates the WebSocket connection, binds event handlers, and schedules
 * linear-backoff reconnection attempts upon disconnect while active.
 *
 * @returns {void}
 */
function _tryConnect() {
  socket = new WebSocket(getWsUrl());

  socket.onopen = () => {
    retryDelay = 10000;
  };

  socket.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data);
      messageHandler?.(msg);
      for (const fn of extraListeners) {
        try {
          fn(msg);
        } catch {}
      }
    } catch {}
  };

  socket.onclose = () => {
    if (!active) return;
    const delay = retryDelay;
    retryDelay += 10000;
    retryTimer = setTimeout(_tryConnect, delay);
  };

  socket.onerror = () => {
    socket.close();
  };
}

/**
 * Registers the primary event-stream handler without immediately opening a socket.
 * Ensures subsequent `reconnect()` calls (e.g. after login or registration) have a handler.
 *
 * @param {(msg: { type: string, data: any }) => void} onMessage - Primary callback invoked on each incoming WebSocket message.
 * @returns {void}
 * @example
 * ```js
 * setMessageHandler((msg) => handleServerEvent(msg));
 * ```
 */
export function setMessageHandler(onMessage) {
  messageHandler = onMessage;
}

/**
 * Opens the WebSocket event-stream connection and optionally sets the primary message handler.
 *
 * @param {(msg: { type: string, data: any }) => void} [onMessage] - Optional primary callback invoked on each incoming WebSocket message.
 * @returns {void}
 * @example
 * ```js
 * connect((msg) => {
 *   console.log("Event received:", msg.type, msg.data);
 * });
 * ```
 */
export function connect(onMessage) {
  disconnect();
  active = true;
  if (onMessage) messageHandler = onMessage;
  _tryConnect();
}

/**
 * Closes the active WebSocket connection and cancels any pending reconnect timer.
 *
 * @returns {void}
 * @example
 * ```js
 * disconnect();
 * ```
 */
export function disconnect() {
  active = false;
  clearTimeout(retryTimer);
  retryTimer = null;
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
}

/**
 * Reconnects the WebSocket using the previously registered primary message handler
 * (for example, after the browser session token changes).
 *
 * @returns {void}
 * @example
 * ```js
 * reconnect();
 * ```
 */
export function reconnect() {
  const prevHandler = messageHandler;
  disconnect();
  if (prevHandler) connect(prevHandler);
}
