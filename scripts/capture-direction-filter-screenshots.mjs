#!/usr/bin/env node
/**
 * Mobile screenshots with "To Staten Island" direction filter (375×812).
 * Requires: npm run build && npx vite preview --host 127.0.0.1 --port 4173
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const baseUrl = process.argv[2]?.replace(/\/$/, "") ?? "http://127.0.0.1:4173";
const label = process.argv[3] ?? "shot";
const OUT = "/opt/cursor/artifacts/map-filter-notes";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});

await page.addInitScript(() => {
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
  );
});

await page.goto(`${baseUrl}/`);
await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
const sheet = page.locator(".sheet");
const handle = page.locator(".sheet__handle");
for (let i = 0; i < 4; i++) {
  if ((await sheet.getAttribute("data-snap")) === "half") break;
  await handle.click({ force: true });
  await page.waitForTimeout(200);
}
const direction = page.locator(".direction-pill");
while ((await direction.getAttribute("data-direction")) !== "to_staten_island") {
  await direction.click();
  await page.waitForTimeout(100);
}
await page.waitForTimeout(600);

const path = join(OUT, `${label}-375x812.png`);
await page.screenshot({ path, fullPage: false });
console.log(path);
await browser.close();