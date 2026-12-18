/**
 * Singleton reactive sidebar state.
 *
 * Intentionally NOT a Pinia store — the app-wide persist plugin would save
 * and restore collapsed state across full browser reloads, whereas the
 * sidebar should default to the compact mini rail on a fresh page load and
 * then stay expanded (or minimized) across in-app route navigations until
 * the user toggles it again.
 */
import { ref } from "vue";

const isCollapsed = ref(true);

/**
 * Explicitly sets the sidebar collapsed state.
 *
 * @param {boolean} val - `true` to collapse into the mini rail, `false` to expand.
 * @returns {void}
 */
function setCollapsed(val) {
  isCollapsed.value = Boolean(val);
}

/**
 * Toggles the sidebar between collapsed and expanded states.
 *
 * @returns {void}
 */
function toggle() {
  isCollapsed.value = !isCollapsed.value;
}

/**
 * Composable returning the singleton reactive sidebar state and toggle helpers.
 *
 * @returns {{ isCollapsed: import("vue").Ref<boolean>, setCollapsed: typeof setCollapsed, toggle: typeof toggle }} Sidebar reactive ref and mutators.
 * @example
 * ```js
 * const { isCollapsed, toggle, setCollapsed } = useSidebarStore();
 * toggle();
 * ```
 */
export function useSidebarStore() {
  return {
    isCollapsed,
    setCollapsed,
    toggle,
  };
}
