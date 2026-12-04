import preact from "@preact/preset-vite";
import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [preact()],
  root: "client",
  resolve: {
    alias: {
      "@config": path.resolve(__dirname, "config"),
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