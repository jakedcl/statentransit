#!/usr/bin/env node
/**
 * Welcome landing screenshots for brand QA (CI or local).
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 node scripts/capture-welcome-landing-screenshots.mjs
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const outDir =
  process.env.WELCOME_SCREENSHOT_DIR ?? "/cursor/stores/bot/simbus-brand";
const base = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173").replace(
  /\/$/,
  "",
);

const shots = [
  { name: "welcome-1920x1080.png", width: 1920, height: 1080 },
  { name: "welcome-1440x900.png", width: 1440, height: 900 },
  { name: "welcome-1280x800.png", width: 1280, height: 800 },
  { name: "welcome-1024x768.png", width: 1024, height: 768 },
  { name: "welcome-390x844.png", width: 390, height: 844 },
  { name: "welcome-375x667.png", width: 375, height: 667 },
];

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
for (const { name, width, height } of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${base}/welcome`, { waitUntil: "networkidle" });
  await page.waitForSelector("html.welcome-doc");
  await page.waitForSelector(".welcome-app-preview img", { state: "visible" });
  await page.screenshot({ path: join(outDir, name), fullPage: false });
  await page.close();
}
await browser.close();
console.log(`Saved ${shots.length} screenshots to ${outDir}`);