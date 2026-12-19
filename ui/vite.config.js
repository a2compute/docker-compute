import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import fs from "fs";
import os from "os";
import path from "path";
import process from "process";
import { URL, fileURLToPath } from "url";
import vueDevTools from "vite-plugin-vue-devtools";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const novncRfbPath =
  [
    path.resolve(__dirname, "node_modules/@novnc/novnc/core/rfb.js"),
    path.resolve(__dirname, "../node_modules/@novnc/novnc/core/rfb.js"),
  ].find((p) => fs.existsSync(p)) ||
  path.resolve(__dirname, "../node_modules/@novnc/novnc/core/rfb.js");

const CONFIG_PATH = path.join(os.homedir(), ".a2compute", "config.json");

/**
 * Normalizes a configured URL string by trimming whitespace and stripping trailing slashes.
 *
 * @param {string | null | undefined} value - Raw URL string.
 * @returns {string | null} Normalized URL or `null` when empty.
 */
function normalizeUrl(value) {
  const trimmed = String(value ?? "").trim();
  return trimmed ? trimmed.replace(/\/+$/, "") : null;
}

/**
 * Reads runtime API and UI URLs from environment variables and `~/.a2compute/config.json`
 * (priority: env var > config file > null).
 *
 * @returns {{ apiUrl: string | null, uiUrl: string | null }} Resolved runtime URLs.
 */
function readA2ComputeRuntimeConfig() {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  } catch {
    file = {};
  }
  return {
    apiUrl:
      normalizeUrl(process.env.A2COMPUTE_API_URL) ||
      normalizeUrl(file.url) ||
      null,
    uiUrl:
      normalizeUrl(process.env.A2COMPUTE_UI_URL) ||
      normalizeUrl(file.uiUrl) ||
      null,
  };
}

/**
 * Computes Vite `server.allowedHosts` automatically from the configured `--ui-url`
 * (plus optional comma-separated `A2COMPUTE_ALLOWED_HOSTS`).
 *
 * @returns {string[] | undefined} Extra allowed hostnames, or `undefined` to use Vite defaults.
 */
function resolveAllowedHosts() {
  const hosts = new Set();
  const { uiUrl } = readA2ComputeRuntimeConfig();
  if (uiUrl) {
    try {
      hosts.add(new URL(uiUrl).hostname);
    } catch {
      // ignore malformed URL
    }
  }
  try {
    const file = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    if (Array.isArray(file.allowedHosts)) {
      for (const h of file.allowedHosts) {
        const trimmed = String(h ?? "").trim();
        if (trimmed) hosts.add(trimmed);
      }
    }
  } catch {
    // ignore missing/invalid config
  }
  for (const entry of String(process.env.A2COMPUTE_ALLOWED_HOSTS || "").split(",")) {
    const trimmed = entry.trim();
    if (trimmed) hosts.add(trimmed);
  }
  return hosts.size > 0 ? [...hosts] : undefined;
}

/**
 * Reads runtime API and UI URLs for static production builds from explicit build-time
 * environment variables only (never bakes a developer's local `~/.a2compute/config.json`).
 *
 * @returns {{ apiUrl: string | null, uiUrl: string | null }} Build-time runtime URLs.
 */
function readBuildTimeRuntimeConfig() {
  return {
    apiUrl: normalizeUrl(process.env.A2COMPUTE_API_URL) || null,
    uiUrl: normalizeUrl(process.env.A2COMPUTE_UI_URL) || null,
  };
}

/**
 * Vite plugin that exposes live `~/.a2compute/config.json` URLs at `/a2compute-config.json`
 * in dev/preview servers (re-read on every request) and emits build-time defaults during production builds.
 *
 * @returns {import("vite").Plugin} Configured Vite plugin instance.
 */
function a2computeRuntimeConfigPlugin() {
  const serveConfigMiddleware = (req, res, next) => {
    const reqPath = (req.url || "").split("?")[0];
    if (reqPath !== "/a2compute-config.json") {
      next();
      return;
    }
    const payload = JSON.stringify(readA2ComputeRuntimeConfig());
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(payload);
  };

  return {
    name: "a2compute-runtime-config",
    configureServer(server) {
      server.middlewares.use(serveConfigMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveConfigMiddleware);
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "a2compute-config.json",
        source: JSON.stringify(readBuildTimeRuntimeConfig(), null, 2) + "\n",
      });
    },
  };
}

const allowedHosts = resolveAllowedHosts();

export default defineConfig({
  // Expose env vars prefixed with VITE_ (default) OR A2COMPUTE_ to the browser.
  envPrefix: ["VITE_", "A2COMPUTE_"],
  plugins: [vue(), vueDevTools(), a2computeRuntimeConfigPlugin()],
  ...(allowedHosts ? { server: { allowedHosts } } : {}),
  resolve: {
    alias: {
      "@novnc/novnc/core/rfb.js": novncRfbPath,
    },
  },
  optimizeDeps: {
    include: ["wordcloud", "@dagrejs/dagre"],
    exclude: ["@novnc/novnc"],
  },
  build: {
    target: "esnext",
    commonjsOptions: { include: [/wordcloud/, /dagre/, /node_modules/] },
  },
});
