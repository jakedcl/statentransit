import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import preact from "@preact/preset-vite";
import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";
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

/**
 * Sends source maps to Sentry so stack traces show real code, then deletes them from the build.
 * Only Workers Builds has the token; without it nothing is uploaded and no maps are made.
 */
function uploadSourceMaps() {
  const authToken = process.env.SENTRY_AUTH_TOKEN;
  if (!authToken) return [];
  const commit = process.env.WORKERS_CI_COMMIT_SHA;
  return sentryVitePlugin({
    org: "dcldev",
    project: "statentransit",
    authToken,
    telemetry: false,
    ...(commit ? { release: { name: commit } } : {}),
    // A Sentry outage must not block a deploy.
    errorHandler: (error) => console.warn("Sentry source maps not uploaded:", error.message),
  });
}

export default defineConfig({
  plugins: [injectShareMeta(), emitSecurityHeaders(), preact(), uploadSourceMaps()],
  root: "client",
  // Lets the build drop the parts of Sentry this app never uses.
  define: { __SENTRY_TRACING__: false, __SENTRY_DEBUG__: false },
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
