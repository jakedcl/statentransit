#!/usr/bin/env node
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
    vehicleRecordedAtTime: NOW(),
    vehicleRef: `bus-${route}`,
    tripId: `trip-${route}`,
    schedulePunctuality: "on_time",
    scheduleDeltaMinutes: 0,
    observationAgeSeconds: 15,
  };
}

async function baseMocks(page) {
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
}

const nearbyRows = [
  {
    stopId: "805154",
    name: "slosson av/si ep en eb",
    lat: 40.6152,
    lon: -74.1338,
  },
  {
    stopId: "203614",
    name: "SCHMIDTS LN/SLOSSON AV",
    lat: 40.6155,
    lon: -74.1335,
  },
  {
    stopId: "901171",
    name: "B.B.T./Andes Road (N.B.)",
    lat: 40.6148,
    lon: -74.1342,
  },
];

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});

await baseMocks(page);
await page.addInitScript(() => {
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({ lat: 40.615, lon: -74.134, at: new Date().toISOString() }),
  );
});

const geo = {
  stops: Object.fromEntries(
    nearbyRows.map((row) => [row.stopId, { name: row.name, lat: row.lat, lon: row.lon }]),
  ),
  routeDirectionStops: {
    SIM33: { "0": ["805154"] },
    SIM33C: { "0": ["203614"] },
    SIM3C: { "0": ["901171"] },
  },
  routeDirectionBoardStops: {
    SIM33: { "0": ["805154"] },
    SIM33C: { "0": ["203614"] },
    SIM3C: { "0": ["901171"] },
  },
  routeDirectionAlightStops: {
    SIM33: { "0": ["805154"] },
    SIM33C: { "0": ["203614"] },
    SIM3C: { "0": ["901171"] },
  },
  routeDirectionPatterns: {},
};
await page.route("**/api/gtfs/geo*", (route) => route.fulfill({ json: geo }));
await page.route("**/api/stops/monitoring?*", (route) =>
  route.fulfill({
    json: {
      "805154": {
        stopCode: "805154",
        responseTimestamp: NOW(),
        fetchedAt: NOW(),
        arrivals: [arrival("SIM33", 5, "ELTNGVLLE TRANS CTR via HYLAN via RICH")],
        alerts: [],
      },
      "203614": {
        stopCode: "203614",
        responseTimestamp: NOW(),
        fetchedAt: NOW(),
        arrivals: [arrival("SIM33C", 8, "MIDTOWN via CHURCH ST via MADISON AV")],
        alerts: [],
      },
      "901171": {
        stopCode: "901171",
        responseTimestamp: NOW(),
        fetchedAt: NOW(),
        arrivals: [arrival("SIM3C", 12, "PORT RICHMOND via WATCHOGUE RD")],
        alerts: [],
      },
    },
  }),
);

await page.goto(`${BASE}/`);
await page.waitForSelector(".nearby-stops .stop-card");
await page.screenshot({
  path: join(OUT, "readable-names-home-nearby-375x812.png"),
  fullPage: false,
});

await page.route("**/api/routes/SIM3C/vehicles", (route) =>
  route.fulfill({
    json: {
      lineRef: "SIM3C",
      responseTimestamp: NOW(),
      fetchedAt: NOW(),
      vehicles: [],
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
          directionLabel: "To Staten Island",
          stops: [
            { stopId: "805154", name: "slosson av/si ep en eb" },
            { stopId: "901171", name: "B.B.T./Andes Road (N.B.)" },
            { stopId: "803221", name: "hugh carey tunnel/west st.non-public" },
            { stopId: "203614", name: "SCHMIDTS LN/SLOSSON AV" },
          ],
        },
      ],
    },
  }),
);
await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));

await page.goto(`${BASE}/route/SIM3C`);
await page.waitForSelector(".route-timeline__name");
await page.screenshot({
  path: join(OUT, "readable-names-route-sim3c-375x812.png"),
  fullPage: false,
});

await browser.close();
console.log("saved screenshots to", OUT);