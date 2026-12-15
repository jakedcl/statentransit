#!/usr/bin/env node
/**
 * 375×812 home map screenshots for brand-chip placement (location off, GPS, Downtown hub).
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:8787 node scripts/capture-home-brand-chip-screenshots.mjs <prefix>
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

const OUT = "/opt/cursor/artifacts";
const BASE = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const prefix = process.argv[2] ?? "after";
mkdirSync(OUT, { recursive: true });

const SI_GPS = { lat: 40.6149, lon: -74.1345, source: "gps" };
const HUB = { lat: 40.712, lon: -74.0082, source: "hub" };

async function mockMap(page) {
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: true, scheduleReliable: true } }),
  );
  await page.route("**/api/gtfs/geo", (route) =>
    route.fulfill({ json: { stops: {}, routeDirectionStops: {}, routeDirectionBoardStops: {} } }),
  );
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ body: LINES_JSON, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/routes/active", (route) =>
    route.fulfill({ json: { routes: [] } }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { asOf: new Date().toISOString(), vehicles: [], routes: [] } }),
  );
  await page.route("**/api/network/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        routes: [],
        vehicles: [],
      },
    }),
  );
}

async function waitHomeMap(page) {
  await page.goto(`${BASE}/`);
  await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
  await page.waitForFunction(
    () => {
      const m = document.querySelector(".network-map-host")?.__maplibreMap;
      return Boolean(m?.loaded() && !m.isMoving());
    },
    { timeout: 60_000 },
  );
  await page.waitForTimeout(800);
}

async function shot(page, name) {
  const path = join(OUT, `${prefix}-home-brand-${name}-375x812.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
await mockMap(page);

await page.addInitScript(() => localStorage.removeItem("statentransit.userLocation"));
await waitHomeMap(page);
await shot(page, "location-off");

await page.addInitScript((loc) => {
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({ ...loc, at: new Date().toISOString() }),
  );
}, SI_GPS);
await page.reload();
await waitHomeMap(page);
await shot(page, "gps");

await page.addInitScript((loc) => {
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({ ...loc, at: new Date().toISOString() }),
  );
}, HUB);
await page.reload();
await waitHomeMap(page);
await shot(page, "downtown-hub");

await browser.close();