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

async function denyLocation(page) {
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
    const error = { code: 1, PERMISSION_DENIED: 1 };
    navigator.geolocation.getCurrentPosition = (_ok, no) => no?.(error);
    navigator.geolocation.watchPosition = (_ok, no) => {
      no?.(error);
      return 0;
    };
  });
}

async function openLocationMenu(page) {
  await page.locator('[data-testid="home-location-control"] button').click();
  await page.waitForSelector("#location-menu", { state: "visible" });
  await page.waitForTimeout(500);
}

async function shot(page, name) {
  const path = join(OUT, name);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

const browser = await chromium.launch();

for (const { w, h, name, failVehicles } of [
  { w: 375, h: 812, name: "location-menu-mobile-375x812.png", failVehicles: true },
  { w: 375, h: 667, name: "location-menu-mobile-375x667.png", failVehicles: true },
  { w: 375, h: 812, name: "location-menu-mobile-no-pill-375x812.png", failVehicles: false },
]) {
  const page = await browser.newPage();
  await denyLocation(page);
  const { triggerBusStatus } = await mock(page, failVehicles);
  await page.setViewportSize({ width: w, height: h });
  await page.goto(`${BASE}/`);
  await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
  if (failVehicles) {
    await triggerBusStatus();
    await page.waitForSelector(".shell-map__status", { timeout: 15_000 });
  }
  await page.waitForSelector("text=Location is off.", { timeout: 15_000 });
  await openLocationMenu(page);
  await shot(page, name);
  await page.close();
}

const desktop = await browser.newPage();
await denyLocation(desktop);
await mock(desktop, false);
await desktop.setViewportSize({ width: 1280, height: 800 });
await desktop.goto(`${BASE}/`);
await desktop.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
await openLocationMenu(desktop);
await shot(desktop, "location-menu-desktop-1280x800.png");
await desktop.close();

await browser.close();