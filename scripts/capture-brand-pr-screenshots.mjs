#!/usr/bin/env node
/**
 * PR comparison shots (390×844 mobile, 1440×900 desktop): home, stop, planner.
 * Usage: npm run build && npx vite preview --host 127.0.0.1 --port 4173 &
 *        node scripts/capture-brand-pr-screenshots.mjs [outDir]
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const outDir =
  process.argv[2] ?? join("/cursor/stores/bot/simbus-brand", "pr-screenshots");
const baseUrl = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173").replace(
  /\/$/,
  "",
);

mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();

async function shot(name, width, height, path, setup) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
  });
  await page.addInitScript(() => {
    localStorage.setItem("st.welcomeSeen", "1");
  });
  await page.goto(`${baseUrl}${path}`, { waitUntil: "networkidle" });
  if (setup) await setup(page);
  await page.screenshot({ path: join(outDir, name), fullPage: false });
  await page.close();
  console.log("Wrote", join(outDir, name));
}

await shot("pr-mobile-home-390x844.png", 390, 844, "/", async (page) => {
  await page.waitForSelector(".panel-brand-row .brand-wordmark__name");
  await page.waitForSelector(".stop-card--arrivals", { timeout: 60_000 }).catch(() => {});
});

await shot("pr-desktop-home-1440x900.png", 1440, 900, "/", async (page) => {
  await page.waitForSelector(".panel-brand-row");
});

await shot("pr-mobile-stop-390x844.png", 390, 844, "/stop/200535", async (page) => {
  await page.waitForSelector(".stop-card--detail, .sheet__content", { timeout: 60_000 });
});

await shot("pr-desktop-stop-1440x900.png", 1440, 900, "/stop/200535");

await shot("pr-mobile-planner-390x844.png", 390, 844, "/plan?to=1", async (page) => {
  await page.waitForSelector(".plan-page, .plan-fields-card", { timeout: 60_000 });
});

await shot("pr-desktop-planner-1440x900.png", 1440, 900, "/plan?to=1");

await browser.close();
console.log("Screenshots in", outDir);