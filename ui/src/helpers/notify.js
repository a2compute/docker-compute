/**
 * Thin wrapper around the browser Web Notifications API.
 * Call requestPermission() once on app startup.
 * Call notify() from anywhere to fire an OS-level notification.
 */

/**
 * Prompts the user for browser Notification permission if not yet decided.
 *
 * @returns {void}
 * @example
 * ```js
 * requestPermission();
 * ```
 */
export function requestPermission() {
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }
}

/**
 * Fires a system OS-level notification if browser notification permission is granted.
 *
 * @param {string} title - Notification heading text.
 * @param {string} body - Descriptive message body shown beneath the title.
 * @returns {void}
 * @example
 * ```js
 * notify("PC Ready", "agent-01 finished booting.");
 * ```
 */
export function notify(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;
  new Notification(title, { body, icon: "/src/assets/images/favicon.jpg" });
}
