import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import preact from "@preact/preset-vite";
import { defineConfig, type Plugin } from "vite";
import {
  SECURITY_HEADERS,
  cloudflareHeadersFile,
} from "./config/security-headers.ts";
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

/** Writes `dist/client/_headers` from the shared header set after the client build. */
function emitSecurityHeaders(): Plugin {
  let outDir = "";
  return {
    name: "emit-security-headers",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      mkdirSync(outDir, { recursive: true });
      writeFileSync(path.join(outDir, "_headers"), cloudflareHeadersFile());
    },
  };
}

export default defineConfig({
  plugins: [injectShareMeta(), emitSecurityHeaders(), preact()],
  root: "client",
  resolve: {
    alias: {
      "@config": path.resolve(__dirname, "config"),
      "@planner": path.resolve(__dirname, "shared/planner/index.ts"),
    },
  },
  preview: {
    headers: { ...SECURITY_HEADERS },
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
