import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "test/e2e",
  timeout: 45_000,
  globalTimeout: process.env.CI ? 600_000 : undefined,
  /** One retry in CI; a test that only passes on retry is reported as flaky. */
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  use: {
    browserName: "chromium",
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173",
    /** Most specs expect the arrivals home; first-visit welcome overrides this. */
    storageState: "test/e2e/fixtures/returning-user-storage.json",
  },
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});