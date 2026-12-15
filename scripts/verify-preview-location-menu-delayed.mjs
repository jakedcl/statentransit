#!/usr/bin/env node
/**
 * Live preview check: open location menu before buses status pill, wait for pill, assert clearance.
 * Usage: node scripts/verify-preview-location-menu-delayed.mjs [baseUrl]
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = "/opt/cursor/artifacts";
const BASE = (process.argv[2] ?? "https://lurk-mobile-location-menu-pill-ebca-statentransit.statentransit.workers.dev").replace(
  /\/$/,
  "",
);
mkdirSync(OUT, { recursive: true });

for (const height of [812, 667]) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 375, height },
    geolocation: { latitude: 40.6437, longitude: -74.0777 },
    permissions: [],
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
    const error = { code: 1, PERMISSION_DENIED: 1 };
    navigator.geolocation.getCurrentPosition = (_ok, no) => no?.(error);
    navigator.geolocation.watchPosition = (_ok, no) => {
      no?.(error);
      return 0;
    };
  });

  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-testid="home-location-control"] button').click({ timeout: 20_000 });
  await page.waitForSelector("#location-menu", { state: "visible" });

  const status = page.locator(".shell-map__status");
  await status.waitFor({ state: "visible", timeout: 90_000 });
  await status.filter({ hasText: "Buses aren't on the map yet." }).waitFor({ timeout: 90_000 });

  await page.waitForFunction(() => {
    const menu = document.getElementById("location-menu");
    const chip = document.querySelector(".shell-map__status");
    if (!menu || !chip) return false;
    const mr = menu.getBoundingClientRect();
    const sr = chip.getBoundingClientRect();
    return mr.bottom <= sr.top - 1;
  });

  const geom = await page.evaluate(() => {
    const menu = document.getElementById("location-menu");
    const chip = document.querySelector(".shell-map__status");
    const mr = menu.getBoundingClientRect();
    const sr = chip.getBoundingClientRect();
    return {
      menu: { top: mr.top, bottom: mr.bottom },
      chip: { top: sr.top, bottom: sr.bottom },
      chipText: chip.textContent,
    };
  });
  console.log(`${height}px`, JSON.stringify(geom));

  const path = join(OUT, `location-menu-preview-delayed-pill-375x${height}.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);

  await browser.close();
}