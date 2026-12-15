#!/usr/bin/env node
/**
 * Before/after screenshots: location menu vs buses status pill (mobile) and desktop heading.
 * Usage: PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 node scripts/capture-location-menu-pill-fix.mjs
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

async function mock(page, failVehicles = false) {
  let vehicleRequests = 0;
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
  await page.route("**/api/vehicles", (r) => {
    vehicleRequests++;
    if (failVehicles) {
      return r.fulfill({
        json: { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" },
      });
    }
    return r.fulfill({ json: { vehicles: [], routes: [] } });
  });
  return {
    triggerBusStatus: async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      const start = Date.now();
      while (vehicleRequests < 2 && Date.now() - start < 15_000) {
        await page.waitForTimeout(200);
      }
    },
  };
}

async function openLocationMenu(page) {
  await page.locator('[data-testid="home-location-control"] button').click();
  await page.waitForSelector("#location-menu", { state: "visible" });
  await page.waitForTimeout(400);
}

async function shot(page, name) {
  const path = join(OUT, name);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.addInitScript(() => localStorage.removeItem("statentransit.userLocation"));

const { triggerBusStatus } = await mock(page, true);
await page.setViewportSize({ width: 375, height: 812 });
await page.goto(`${BASE}/`);
await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
await triggerBusStatus();
await page.waitForSelector(".shell-map__status", { timeout: 15_000 });
await openLocationMenu(page);
await shot(page, process.env.SCREENSHOT_LABEL_PREFIX
  ? `${process.env.SCREENSHOT_LABEL_PREFIX}location-menu-mobile-buses-status.png`
  : "location-menu-mobile-buses-status-after.png");

await page.setViewportSize({ width: 1280, height: 800 });
await mock(page, false);
await page.goto(`${BASE}/`);
await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
await openLocationMenu(page);
await shot(page, "location-menu-desktop-location-off-after.png");

await browser.close();