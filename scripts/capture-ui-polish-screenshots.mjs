#!/usr/bin/env node
/**
 * UI polish PR screenshots (375×812): home, layers, stop, route, planner.
 * Usage: npm run build && node scripts/capture-ui-polish-screenshots.mjs <baseUrl> <prefix>
 * Example: node scripts/capture-ui-polish-screenshots.mjs http://127.0.0.1:4173 before
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const baseUrl = process.argv[2]?.replace(/\/$/, "");
const prefix = process.argv[3] ?? "ui-polish";
if (!baseUrl) {
  console.error("Usage: node scripts/capture-ui-polish-screenshots.mjs <baseUrl> <prefix>");
  process.exit(1);
}

const OUT = join("/opt/cursor/artifacts", "ui-polish-pr");
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

const NOW = () => new Date().toISOString();

function arrival(route, minutes, dest) {
  const at = new Date(Date.now() + minutes * 60_000).toISOString();
  return {
    lineRef: `MTA NYCT_${route}`,
    routeShortName: route,
    directionId: 0,
    destinationName: dest,
    expectedArrivalTime: at,
    aimedArrivalTime: at,
    minutesAway: minutes,
    distanceFromStopMeters: 400,
    numberOfStopsAway: 1,
    proximityText: "1 stop away",
    occupancy: null,
    trackingState: "live",
    vehicleRef: `bus-${route}`,
    tripId: `trip-${route}`,
    schedulePunctuality: "on_time",
    scheduleDeltaMinutes: 0,
    observationAgeSeconds: 15,
  };
}

const nearbyRows = [
  { stopId: "200535", name: "Victory Blvd / Mountainview Av", lat: 40.6149, lon: -74.1345 },
  { stopId: "805154", name: "Slosson Av / Staten Island Expwy", lat: 40.6152, lon: -74.1338 },
];

const geo = {
  stops: Object.fromEntries(
    nearbyRows.map((row) => [row.stopId, { name: row.name, lat: row.lat, lon: row.lon }]),
  ),
  routeDirectionStops: {
    SIM3C: { "0": ["200535", "805154"] },
    SIM33: { "0": ["200535"] },
  },
  routeDirectionBoardStops: {
    SIM3C: { "0": ["200537", "200535", "805154"] },
    SIM3: { "0": ["200537"] },
    SIM33: { "0": ["200535"] },
  },
  routeDirectionAlightStops: {
    SIM3C: { "0": ["200535", "805154"] },
    SIM33: { "0": ["200535"] },
  },
  routeDirectionPatterns: {},
};

async function wireMocks(page) {
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ body: LINES_JSON, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/gtfs/geo*", (route) => route.fulfill({ json: geo }));
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false } }),
  );
  await page.route("**/api/routes/status*", (route) =>
    route.fulfill({ json: { asOf: NOW(), routes: [] } }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: { asOf: NOW(), fetchedAt: NOW(), source: "fixture", vehicles: [], routes: [] },
    }),
  );
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({
      json: {
        "200535": {
          stopCode: "200535",
          responseTimestamp: NOW(),
          fetchedAt: NOW(),
          arrivals: [
            arrival("SIM3C", 5, "MIDTOWN VIA N GANNON AV"),
            arrival("SIM3C", 12, "MIDTOWN VIA N GANNON AV"),
            arrival("SIM33", 18, "MIDTOWN VIA CHURCH ST"),
          ],
          alerts: [],
        },
        "805154": {
          stopCode: "805154",
          responseTimestamp: NOW(),
          fetchedAt: NOW(),
          arrivals: [arrival("SIM3C", 9, "PORT RICHMOND via WATCHOGUE RD")],
          alerts: [],
        },
      },
    }),
  );
  await page.route("**/api/stops/200537", (route) =>
    route.fulfill({
      json: {
        id: "200537",
        code: "200537",
        name: "VICTORY BLVD/MANOR RD",
        lat: 40.6142,
        lon: -74.1335,
        direction: null,
        routes: [
          { id: "1", shortName: "SIM3C", longName: "", color: null, textColor: null },
        ],
      },
    }),
  );
  await page.route("**/api/stops/200537/monitoring", (route) =>
    route.fulfill({
      json: {
        stopCode: "200537",
        responseTimestamp: NOW(),
        fetchedAt: NOW(),
        arrivals: [
          arrival("SIM3C", 7, "MIDTOWN VIA N GANNON AV"),
          arrival("SIM33", 22, "MIDTOWN VIA CHURCH ST"),
        ],
        alerts: [],
      },
    }),
  );
  await page.route("**/api/routes/SIM3C/vehicles", (route) =>
    route.fulfill({
      json: {
        lineRef: "SIM3C",
        responseTimestamp: NOW(),
        fetchedAt: NOW(),
        vehicles: [
          {
            vehicleRef: "bus-1",
            routeShortName: "SIM3C",
            destinationName: "Midtown",
            currentStopName: "Victory Blvd / Mountainview Av",
            nextStopId: "200535",
            minutesAway: 4,
            occupancy: null,
            trackingState: "live",
            observationAgeSeconds: 10,
          },
        ],
        alerts: [],
      },
    }),
  );
  await page.route("**/api/routes/SIM3C/layout", (route) =>
    route.fulfill({
      json: {
        route: "SIM3C",
        directions: [
          {
            directionId: 0,
            directionLabel: "To Manhattan",
            stops: [
              { stopId: "200535", name: "VICTORY BLVD/MOUNTAINVIEW AV" },
              { stopId: "805154", name: "SLOSSON AV/STATEN ISLAND EXPWY" },
              { stopId: "203614", name: "SCHMIDTS LN/SLOSSON AV" },
            ],
          },
        ],
      },
    }),
  );
  await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
}

async function shot(page, name) {
  const path = join(OUT, `${prefix}-${name}-375x812.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});

await wireMocks(page);
await page.addInitScript(() => {
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({ lat: 40.615, lon: -74.134, at: new Date().toISOString() }),
  );
});

await page.goto(`${baseUrl}/`);
await page.waitForSelector(".stop-card--arrivals", { timeout: 30_000 });
await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 30_000 });
await page.waitForTimeout(400);
await shot(page, "home");

await page.locator("#layers-toggle").click();
await page.waitForSelector(".layers-panel", { timeout: 10_000 });
await page.waitForTimeout(300);
await shot(page, "layers");

await page.locator(".layers-panel__close").click();
await page.waitForSelector(".layers-panel", { state: "detached" });

await page.goto(`${baseUrl}/stop/200537`);
await page.waitForSelector(".stop-view .detail-title", { timeout: 15_000 });
await page.waitForSelector(".stop-also-routes", { timeout: 15_000 });
await page.evaluate(() => {
  const also = document.querySelector(".stop-also-routes");
  also?.scrollIntoView({ block: "end" });
});
await page.waitForTimeout(300);
await shot(page, "stop");

await page.goto(`${baseUrl}/route/SIM3C`);
await page.waitForSelector(".route-timeline__name", { timeout: 15_000 });
await page.waitForTimeout(300);
await shot(page, "route");

await page.goto(`${baseUrl}/plan?to=1`);
await page.waitForSelector("#trip-end", { timeout: 15_000 });
await page.waitForTimeout(300);
await shot(page, "planner");

await browser.close();
console.log(`Wrote ${prefix} screenshots to ${OUT}`);