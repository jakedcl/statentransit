#!/usr/bin/env node
/**
 * Verify map chrome has no Staten Transit wordmark.
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 node scripts/capture-no-map-brand-screenshots.mjs
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "/opt/cursor/artifacts";
const BASE = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173").replace(/\/$/, "");
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

async function mock(page) {
  await page.route("**/api/health", (r) =>
    r.fulfill({ json: { fixtureMode: true, scheduleReliable: true } }),
  );
  await page.route("**/api/gtfs/geo", (r) =>
    r.fulfill({ json: { stops: {}, routeDirectionStops: {} } }),
  );
  await page.route("**/api/network/lines", (r) =>
    r.fulfill({ body: LINES_JSON, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (r) =>
    r.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/routes/active", (r) => r.fulfill({ json: { routes: [] } }));
  await page.route("**/api/vehicles", (r) =>
    r.fulfill({ json: { vehicles: [], routes: [] } }),
  );
  await page.route("**/api/network/vehicles", (r) =>
    r.fulfill({ json: { asOf: new Date().toISOString(), vehicles: [], routes: [] } }),
  );
}

async function shot(page, name) {
  const path = join(OUT, name);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await mock(page);

await page.addInitScript(() => localStorage.removeItem("statentransit.userLocation"));
await page.setViewportSize({ width: 375, height: 812 });
await page.goto(`${BASE}/`);
await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
await page.waitForTimeout(1500);
await shot(page, "no-map-brand-home-mobile-375x812.png");

await page.setViewportSize({ width: 1280, height: 800 });
await page.goto(`${BASE}/`);
await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
await page.waitForTimeout(1500);
await shot(page, "no-map-brand-home-desktop-1280x800.png");

await page.setViewportSize({ width: 375, height: 812 });
await page.goto(`${BASE}/route/SIM1`);
await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
await page.waitForTimeout(1500);
await shot(page, "no-map-brand-route-SIM1-mobile-375x812.png");

await browser.close();