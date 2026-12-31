import preact from "@preact/preset-vite";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { shareMetaTags } from "./config/site-share.ts";

function injectShareMeta(): Plugin {
  return {
    name: "inject-share-meta",
    transformIndexHtml: {
      order: "pre",
      handler() {
        return { tags: shareMetaTags() };
      },
    },
  };
}

export default defineConfig({
  plugins: [injectShareMeta(), preact()],
  root: "client",
  resolve: {
    alias: {
      "@config": path.resolve(__dirname, "config"),
      "@planner": path.resolve(__dirname, "shared/planner/index.ts"),
    },
  },
  build: {
    target: ["es2020", "safari15"],
    outDir: "../dist/client",
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, "client/index.html"),
    },
  },
});