#!/usr/bin/env node
/**
 * Nearby stop card with three SIM3C buses sharing one headsign (375×812).
 * Usage: npm run build && node scripts/capture-nearby-dest-dedupe-screenshots.mjs [suffix]
 * suffix: before | after (default after)
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const suffix = process.argv[2] === "before" ? "before" : "after";
const OUT = "/opt/cursor/artifacts";
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173";
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

const NOW = () => new Date().toISOString();

function arrival(route, minutes, dest, index) {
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
    numberOfStopsAway: index + 1,
    proximityText: `${index + 1} stops away`,
    occupancy: null,
    trackingState: "live",
    vehicleRecordedAtTime: NOW(),
    vehicleRef: `bus-${route}-${index}`,
    tripId: `trip-${route}-${index}`,
    schedulePunctuality: "on_time",
    scheduleDeltaMinutes: 0,
    observationAgeSeconds: 15,
  };
}

const DEST = "SOHO HOUSTON ST via CHURCH ST";
const STOP = {
  stopId: "200535",
  name: "Victory Blvd / Mountainview Av",
  lat: 40.6149,
  lon: -74.1345,
};

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});

await page.route("**/api/network/lines", (route) =>
  route.fulfill({ body: LINES_JSON, contentType: "application/json" }),
);
await page.route("**/api/network/map", (route) =>
  route.fulfill({ body: mapBody, contentType: "application/json" }),
);
await page.route("**/api/health", (route) =>
  route.fulfill({ json: { fixtureMode: false } }),
);
await page.route("**/api/routes/status*", (route) =>
  route.fulfill({ json: { asOf: NOW(), routes: [] } }),
);
await page.route("**/api/vehicles", (route) =>
  route.fulfill({
    json: {
      asOf: NOW(),
      fetchedAt: NOW(),
      source: "fixture",
      vehicles: [],
      routes: [],
    },
  }),
);

await page.addInitScript(() => {
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({ lat: 40.615, lon: -74.134, at: new Date().toISOString() }),
  );
});

const geo = {
  stops: {
    [STOP.stopId]: { name: STOP.name, lat: STOP.lat, lon: STOP.lon },
  },
  routeDirectionStops: { SIM3C: { "0": [STOP.stopId] } },
  routeDirectionBoardStops: { SIM3C: { "0": [STOP.stopId] } },
  routeDirectionAlightStops: { SIM3C: { "0": [STOP.stopId] } },
  routeDirectionPatterns: {},
};
await page.route("**/api/gtfs/geo*", (route) => route.fulfill({ json: geo }));
await page.route("**/api/stops/nearby*", (route) =>
  route.fulfill({
    json: {
      asOf: NOW(),
      stops: [
        {
          ...STOP,
          walkMinutes: 2,
          distanceMeters: 320,
          directionLabel: "To Manhattan",
        },
      ],
    },
  }),
);
await page.route("**/api/stops/monitoring?*", (route) =>
  route.fulfill({
    json: {
      [STOP.stopId]: {
        stopCode: "200535",
        responseTimestamp: NOW(),
        fetchedAt: NOW(),
        arrivals: [4, 11, 18].map((minutes, index) =>
          arrival("SIM3C", minutes, DEST, index),
        ),
        alerts: [],
      },
    },
  }),
);

await page.goto(`${BASE}/`);
await page.waitForSelector(".stop-card--arrivals");
const card = page.locator(".stop-card--arrivals").first();
await card.scrollIntoViewIfNeeded();
const box = await card.boundingBox();
if (!box) throw new Error("stop card not found");

const shotPath = join(
  OUT,
  `nearby-dest-dedupe-375x812-${suffix}.png`,
);
await page.screenshot({
  path: shotPath,
  clip: {
    x: 0,
    y: Math.max(0, box.y - 8),
    width: 375,
    height: Math.min(812, box.height + 16),
  },
});

await browser.close();
console.log("Wrote", shotPath);