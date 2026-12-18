import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import vueDevTools from "vite-plugin-vue-devtools";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const novncRfbPath =
  [
    path.resolve(__dirname, "node_modules/@novnc/novnc/core/rfb.js"),
    path.resolve(__dirname, "../node_modules/@novnc/novnc/core/rfb.js"),
  ].find((p) => fs.existsSync(p)) ||
  path.resolve(__dirname, "../node_modules/@novnc/novnc/core/rfb.js");

export default defineConfig({
  // Expose env vars prefixed with VITE_ (default) OR A2COMPUTE_ to the browser.
  envPrefix: ["VITE_", "A2COMPUTE_"],
  plugins: [vue(), vueDevTools()],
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
