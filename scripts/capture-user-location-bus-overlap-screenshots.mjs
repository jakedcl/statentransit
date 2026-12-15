#!/usr/bin/env node
/**
 * Deterministic 375×812 before/after: bus marker on top of user GPS vs user dot visible above.
 * Usage: npm run build && npx wrangler pages dev dist --port 4173 &
 *        node scripts/capture-user-location-bus-overlap-screenshots.mjs
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "/opt/cursor/artifacts";
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173";
const USER = { lat: 40.6149, lon: -74.1345 };
const LEGACY_USER_Z = 480;

mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

const vehiclesPayload = {
  asOf: new Date().toISOString(),
  fetchedAt: new Date().toISOString(),
  source: "fixture",
  routes: ["SIM3C"],
  vehicles: [
    {
      id: "overlap-bus",
      route: "SIM3C",
      lineRef: "SIM3C",
      lat: USER.lat,
      lon: USER.lon,
      directionId: 0,
    },
  ],
};

async function setupPage(browser) {
  const context = await browser.newContext({
    geolocation: { latitude: USER.lat, longitude: USER.lon },
    permissions: ["geolocation"],
    viewport: { width: 375, height: 812 },
  });
  const page = await context.newPage();
  await page.addInitScript((loc) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ lat: loc.lat, lon: loc.lon, at: new Date().toISOString() }),
    );
  }, USER);
  await page.route("**/api/gtfs/geo", (route) =>
    route.fulfill({
      json: {
        stops: {},
        routeDirectionStops: {},
        routeDirectionBoardStops: {},
        routeDirectionAlightStops: {},
        routeDirectionPatterns: {},
      },
    }),
  );
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ body: LINES_JSON, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: true, scheduleReliable: true } }),
  );
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: vehiclesPayload }));
  await page.route("**/api/routes/status*", (route) =>
    route.fulfill({ json: { asOf: new Date().toISOString(), routes: ["SIM3C"] } }),
  );
  return { page, context };
}

async function waitForOverlap(page) {
  await page.goto(`${BASE}/map`);
  await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 30_000 });
  await page.waitForSelector(".network-map-host .bus-marker", { timeout: 20_000 });
  await page.waitForSelector(".network-map-host .network-user-location", { timeout: 15_000 });
  await page.evaluate(() => {
    document.querySelector(".shell")?.style.setProperty("--sheet-h", "72px");
  });
  await page.evaluate((center) => {
    const map = document.querySelector(".network-map-host")?.__maplibreMap;
    if (map) map.jumpTo({ center: [center.lon, center.lat], zoom: 15.5, duration: 0 });
  }, USER);
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".network-map-host .bus-marker").length > 0 &&
      document.querySelectorAll(".network-map-host .network-user-location").length > 0,
    undefined,
    { timeout: 20_000 },
  );
  await page.waitForTimeout(800);
}

const browser = await chromium.launch();

const { page: beforePage, context: beforeCtx } = await setupPage(browser);
await waitForOverlap(beforePage);
await beforePage.evaluate((legacyZ) => {
  const user = document.querySelector(".map-marker-user-location");
  if (user instanceof HTMLElement) user.style.zIndex = String(legacyZ);
}, LEGACY_USER_Z);
await beforePage.screenshot({
  path: join(OUT, "user-location-bus-overlap-before-375x812.png"),
  fullPage: false,
});
await beforeCtx.close();

const { page: afterPage, context: afterCtx } = await setupPage(browser);
await waitForOverlap(afterPage);
await afterPage.screenshot({
  path: join(OUT, "user-location-bus-overlap-after-375x812.png"),
  fullPage: false,
});
await afterCtx.close();

await browser.close();
console.log(`Wrote overlap before/after screenshots to ${OUT}`);