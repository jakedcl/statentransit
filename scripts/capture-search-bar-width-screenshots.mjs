#!/usr/bin/env node
/**
 * Search bar full-width PR screenshots.
 * Usage: npm run build && node scripts/capture-search-bar-width-screenshots.mjs <baseUrl> <prefix>
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const baseUrl = process.argv[2]?.replace(/\/$/, "");
const prefix = process.argv[3] ?? "after";
if (!baseUrl) {
  console.error("Usage: node scripts/capture-search-bar-width-screenshots.mjs <baseUrl> <prefix>");
  process.exit(1);
}

const OUT = join("/opt/cursor/artifacts", "search-bar-width-pr");
mkdirSync(OUT, { recursive: true });

async function measure(page, selectors) {
  return page.evaluate((sel) => {
    const out = {};
    for (const [key, query] of Object.entries(sel)) {
      const el = document.querySelector(query);
      if (!el) {
        out[key] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      out[key] = { x: Math.round(r.x), w: Math.round(r.width), right: Math.round(r.x + r.width) };
    }
    return out;
  }, selectors);
}

async function wireMinimal(page) {
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ path: "src/data/network-map-lines.json", contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ path: "src/data/gtfs-network-map.worker.json", contentType: "application/json" }),
  );
  await page.route("**/api/geo/nearby-stops*", (route) =>
    route.fulfill({
      json: {
        stops: [{ stopId: "200535", name: "Victory Blvd / Manor Rd", lat: 40.615, lon: -74.135 }],
        routeDirectionStops: { SIM3C: { "0": ["200535"] } },
        routeDirectionBoardStops: { SIM3C: { "0": ["200535"] } },
        routeDirectionAlightStops: { SIM3C: { "0": ["200535"] } },
        routeDirectionPatterns: {},
      },
    }),
  );
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({ json: {} }),
  );
  await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
}

async function snap(page, name, viewport) {
  if (viewport) await page.setViewportSize(viewport);
  const path = join(OUT, `${prefix}-${name}.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

const browser = await chromium.launch();

// Mobile home
{
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  await wireMinimal(page);
  await page.goto(`${baseUrl}/`);
  await page.waitForSelector(".where-to-row--home", { timeout: 30_000 });
  await page.waitForTimeout(400);
  const homeM = await measure(page, {
    row: ".where-to-row--home",
    search: "#where-to .search-field",
    tools: ".where-to-row__tools",
  });
  console.log(JSON.stringify({ homeMobile: homeM }));
  await snap(page, "home-mobile-375x812");
  await page.close();
}

// Mobile planner
{
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  await wireMinimal(page);
  await page.goto(`${baseUrl}/plan?to=1`);
  await page.waitForSelector("#trip-end", { timeout: 15_000 });
  await page.waitForTimeout(300);
  const planM = await measure(page, {
    from: ".plan-field-from .search-field",
    to: ".plan-field-to .search-field",
  });
  console.log(JSON.stringify({ plannerMobile: planM }));
  await snap(page, "planner-mobile-375x812");
  await page.close();
}

// Desktop home
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await wireMinimal(page);
  await page.goto(`${baseUrl}/`);
  await page.waitForSelector(".where-to-row--home", { timeout: 30_000 });
  await page.waitForTimeout(400);
  const homeD = await measure(page, {
    row: ".where-to-row--home",
    search: "#where-to .search-field",
    tools: ".where-to-row__tools",
  });
  console.log(JSON.stringify({ homeDesktop: homeD }));
  await snap(page, "home-desktop-1280x800");
  await page.close();
}

await browser.close();
console.log(`Wrote screenshots to ${OUT}`);