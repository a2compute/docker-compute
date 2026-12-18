/**
 * a2compute-core — public API surface.
 * Import individual sub-modules for tree-shaking-friendly access, or consume
 * the named exports from this barrel for convenience.
 */

"use strict";

const config = require("./config");
const apiClient = require("./api-client");
const processManager = require("./process-manager");
const paths = require("./paths");

module.exports = { config, apiClient, processManager, paths };
