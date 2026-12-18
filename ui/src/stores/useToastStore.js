/**
 * Singleton reactive toast queue.
 *
 * Intentionally NOT a Pinia store — the app-wide persist plugin would
 * save and restore toasts across page loads, which is wrong for ephemeral UI.
 *
 * API
 *   add({ id?, title, subtitle?, type?, duration? }) → id
 *   update(id, fields)   — upserts: creates the toast if the id is not found
 *   remove(id)
 *
 * Types: 'pending' | 'progress' | 'success' | 'error' | 'info'
 *   pending/progress → three-dot spinner
 *   success          → green check circle
 *   error            → red × circle
 *   info             → neutral dot
 *
 * Durations:
 *   null / undefined  → no auto-dismiss (use for pending state)
 *   number (ms)       → auto-dismiss after that many milliseconds
 */
import { reactive } from "vue";

const _state = reactive({ toasts: [] });
const _timers = new Map();

/**
 * Enqueues a new toast notification or updates an existing toast with the same `id`.
 *
 * @param {object} opts - Toast notification options.
 * @param {string} [opts.id] - Optional stable toast identifier; auto-generated when omitted.
 * @param {string} opts.title - Primary toast message text.
 * @param {string|null} [opts.subtitle=null] - Optional secondary descriptive line.
 * @param {"pending"|"progress"|"success"|"error"|"info"} [opts.type="info"] - Visual status style.
 * @param {number|null} [opts.duration=3500] - Auto-dismiss delay in milliseconds, or `null` for sticky toasts.
 * @returns {string} Resolved toast identifier.
 */
function add({ id, title, subtitle = null, type = "info", duration = 3500 }) {
  const tid = id ?? `t-${Date.now()}`;
  if (_state.toasts.find((t) => t.id === tid)) {
    _apply(tid, { title, subtitle, type, duration });
    return tid;
  }
  _state.toasts.push({ id: tid, title, subtitle, type });
  _arm(tid, duration);
  return tid;
}

/**
 * Upserts a toast notification by `id`, creating it if not already present or patching its fields.
 *
 * @param {string} id - Unique identifier of the toast to update or create.
 * @param {object} fields - Partial toast properties (`title`, `subtitle`, `type`, `duration`).
 * @returns {void}
 */
function update(id, fields) {
  if (!_state.toasts.find((t) => t.id === id)) {
    add({ id, ...fields });
    return;
  }
  _apply(id, fields);
}

/**
 * Immediately dismisses a toast by `id` and cancels any active auto-dismiss timer.
 *
 * @param {string} id - Unique identifier of the toast to remove.
 * @returns {void}
 */
function remove(id) {
  _disarm(id);
  const i = _state.toasts.findIndex((t) => t.id === id);
  if (i !== -1) _state.toasts.splice(i, 1);
}

/**
 * Applies field mutations to an existing toast and resets its auto-dismiss timer.
 *
 * @param {string} id - Target toast identifier.
 * @param {object} [fields={}] - Fields to patch on the toast object.
 * @param {string} [fields.title] - Updated toast heading.
 * @param {string|null} [fields.subtitle] - Updated subtitle text.
 * @param {"pending"|"progress"|"success"|"error"|"info"} [fields.type] - Updated visual status style.
 * @param {number|null} [fields.duration] - New auto-dismiss delay in milliseconds.
 * @returns {void}
 */
function _apply(id, { title, subtitle, type, duration } = {}) {
  const t = _state.toasts.find((x) => x.id === id);
  if (!t) return;
  _disarm(id);
  if (title !== undefined) t.title = title;
  if (subtitle !== undefined) t.subtitle = subtitle;
  if (type !== undefined) t.type = type;
  _arm(id, duration);
}

/**
 * Arms an auto-dismiss timeout for the specified toast when `duration` is truthy.
 *
 * @param {string} id - Toast identifier.
 * @param {number|null|undefined} duration - Delay in milliseconds before removing the toast.
 * @returns {void}
 */
function _arm(id, duration) {
  if (duration)
    _timers.set(
      id,
      setTimeout(() => remove(id), duration),
    );
}

/**
 * Cancels and deletes any pending auto-dismiss timer for the specified toast.
 *
 * @param {string} id - Toast identifier.
 * @returns {void}
 */
function _disarm(id) {
  if (_timers.has(id)) {
    clearTimeout(_timers.get(id));
    _timers.delete(id);
  }
}

/**
 * Composable returning the singleton reactive toast queue and imperative control methods.
 *
 * @returns {{ toasts: Array<object>, add: typeof add, update: typeof update, remove: typeof remove }} Reactive toast array and queue helpers.
 * @example
 * ```js
 * const toast = useToastStore();
 * const id = toast.add({ title: "Deploying PC...", type: "pending", duration: null });
 * toast.update(id, { title: "PC Ready", type: "success", duration: 3000 });
 * ```
 */
export function useToastStore() {
  return { toasts: _state.toasts, add, update, remove };
}
