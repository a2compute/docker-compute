/**
 * Imperative confirmation dialog — mirrors the native confirm() API but
 * returns a Promise so it integrates cleanly with async/await.
 *
 * Usage:
 *   import { useConfirm } from '../helpers/useConfirm.js'
 *   const { show } = useConfirm()
 *
 *   if (!await show({ title: 'Delete computer', message: '"mypc" will be permanently deleted.', confirmLabel: 'Delete' })) return
 *
 * The dialog component (ConfirmDialog.vue) reads the same singleton state
 * and resolves the promise when the user clicks Confirm or Cancel.
 */

import { reactive } from "vue";

const _state = reactive({
  visible: false,
  title: "Are you sure?",
  message: "",
  confirmLabel: "Confirm",
  /** 'danger' renders a red confirm button; 'warning' renders amber. */
  type: "danger",
  _resolve: null,
});

/**
 * Opens the confirmation dialog with the provided options and returns a Promise
 * that resolves when the user confirms or cancels.
 *
 * @param {object} [opts={}] - Configuration options for the confirmation modal.
 * @param {string} [opts.title="Are you sure?"] - Dialog heading text.
 * @param {string} opts.message - Body text describing the action to confirm.
 * @param {string} [opts.confirmLabel="Confirm"] - Label for the primary confirmation button.
 * @param {"danger"|"warning"} [opts.type="danger"] - Visual severity style for the confirm button.
 * @returns {Promise<boolean>} Resolves to `true` if confirmed, or `false` if canceled.
 */
function show({
  title = "Are you sure?",
  message,
  confirmLabel = "Confirm",
  type = "danger",
} = {}) {
  return new Promise((resolve) => {
    Object.assign(_state, {
      visible: true,
      title,
      message,
      confirmLabel,
      type,
      _resolve: resolve,
    });
  });
}

/**
 * Resolves the pending confirmation promise with `true` and hides the dialog.
 *
 * @returns {void}
 */
function _doConfirm() {
  _state._resolve?.(true);
  _state.visible = false;
}

/**
 * Resolves the pending confirmation promise with `false` and hides the dialog.
 *
 * @returns {void}
 */
function _doCancel() {
  _state._resolve?.(false);
  _state.visible = false;
}

/**
 * Composable returning the singleton reactive confirmation dialog state and controller methods.
 *
 * @returns {{ state: object, show: typeof show, _doConfirm: typeof _doConfirm, _doCancel: typeof _doCancel }} Shared confirmation state and dialog actions.
 * @example
 * ```js
 * const { show } = useConfirm();
 * const confirmed = await show({
 *   title: "Delete computer",
 *   message: '"mypc" will be permanently deleted.',
 *   confirmLabel: "Delete",
 * });
 * ```
 */
export function useConfirm() {
  return { state: _state, show, _doConfirm, _doCancel };
}
