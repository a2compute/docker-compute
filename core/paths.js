/**
 * Resolves workspace-level paths that are shared across all packages.
 * Since this module lives at {workspace}/core/paths.js, its __dirname is
 * always the real path of the core/ directory — even when the CLI is invoked
 * via a global npm link symlink.  One level up is always the workspace root.
 */

"use strict";

const path = require("path");

/** Absolute path to the monorepo root (the directory containing package.json). */
const WORKSPACE_ROOT = path.resolve(__dirname, "..");

/** Directory where API and UI log files are written. */
const LOGS_DIR = path.join(WORKSPACE_ROOT, "logs");

/** PID file written when the API process is started. */
const PID_FILE_API = path.join(WORKSPACE_ROOT, ".a2compute.pids.api");

/** PID file written when the UI process is started. */
const PID_FILE_UI = path.join(WORKSPACE_ROOT, ".a2compute.pids.ui");

module.exports = { WORKSPACE_ROOT, LOGS_DIR, PID_FILE_API, PID_FILE_UI };
