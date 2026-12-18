/**
 * Backwards-compatibility shim.
 * New code should import from useWorkspaceStore or useContainerStore directly.
 * This file exists only so any external references don't break during the migration.
 */

export { useWorkspaceStore } from "./useWorkspaceStore.js";
