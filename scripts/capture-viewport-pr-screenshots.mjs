#!/usr/bin/env node
/**
 * Before/after map viewport screenshots for a PR.
 * Usage: node scripts/capture-viewport-pr-screenshots.mjs <baseUrl> <outPrefix>
 * Example: node scripts/capture-viewport-pr-screenshots.mjs https://statentransit.dcldev.com prod-before
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const baseUrl = process.argv[2]?.replace(/\/$/, "");
const outPrefix = process.argv[3] ?? "screenshot";
if (!baseUrl) {
  console.error("Usage: node scripts/capture-viewport-pr-screenshots.mjs <baseUrl> <outPrefix>");
  process.exit(1);
}

const OUT = "/opt/cursor/artifacts/viewport-pr";
mkdirSync(OUT, { recursive: true });

async function waitMapSettled(page) {
  const vw = page.viewportSize()?.width ?? 0;
  await page.waitForFunction(
    (viewportWidth) => {
      const host = document.querySelector(".network-map-host");
      const m = host?.__maplibreMap;
      if (!host || !m?.loaded()) return false;
      if (typeof host.__readMapPadding === "function") {
        const pad = host.__readMapPadding();
        if (viewportWidth === 375 && pad.bottom < 350) return false;
        if (viewportWidth === 1280 && pad.left < 300) return false;
      }
      return !m.isMoving();
    },
    vw,
    { timeout: 60_000 },
  );
  await page.waitForTimeout(400);
}

async function waitMap(page) {
  await page.goto(`${baseUrl}/map`);
  await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
  if (page.viewportSize()?.width === 375) {
    const sheet = page.locator(".sheet");
    const handle = page.locator(".sheet__handle");
    for (let i = 0; i < 4; i++) {
      const snap = await sheet.getAttribute("data-snap");
      if (snap === "half") break;
      await handle.click({ force: true });
      await page.waitForTimeout(200);
    }
  }
  await waitMapSettled(page);
}

async function waitRoute(page) {
  await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
  await page.waitForFunction(() =>
    Boolean(document.querySelector(".network-map-host")?.dataset.selectedRoute),
  );
  if (page.viewportSize()?.width === 375) {
    const sheet = page.locator(".sheet");
    const handle = page.locator(".sheet__handle");
    for (let i = 0; i < 4; i++) {
      const snap = await sheet.getAttribute("data-snap");
      if (snap === "half") break;
      await handle.click({ force: true });
      await page.waitForTimeout(250);
    }
  }
  await waitMapSettled(page);
  await page.waitForTimeout(800);
}

async function shot(page, name) {
  const path = join(OUT, `${outPrefix}-${name}.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

const browser = await chromium.launch();
try {
  {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await waitMap(page);
    await shot(page, "mobile-home");
    await page.goto(`${baseUrl}/route/SIM1C`);
    await waitRoute(page);
    await shot(page, "mobile-route-sim1c");
  }
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await waitMap(page);
    await shot(page, "desktop-home");
    await page.goto(`${baseUrl}/route/SIM1C`);
    await waitRoute(page);
    await shot(page, "desktop-route-sim1c");
  }
} finally {
  await browser.close();
}