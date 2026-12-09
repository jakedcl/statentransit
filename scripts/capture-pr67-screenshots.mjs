#!/usr/bin/env node
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "/opt/cursor/artifacts";
const BASE = "http://127.0.0.1:4173";
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

async function mockMap(page) {
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ body: LINES_JSON, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        vehicles: [],
        routes: [],
      },
    }),
  );
  await page.route("**/api/routes/status*", (route) =>
    route.fulfill({ json: { asOf: new Date().toISOString(), routes: [] } }),
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await mockMap(page);

/** Zoom map to a lat/lon box using the maplibre handle exposed on the host. */
async function fitBox(swLat, swLon, neLat, neLon) {
  await page.waitForFunction(() => {
    const host = document.querySelector(".network-map-host");
    const m = host?.__maplibreMap;
    return host?.getAttribute("data-map-init") && m?.loaded();
  });
  await page.evaluate(
    ({ swLat, swLon, neLat, neLon }) => {
      const host = document.querySelector(".network-map-host");
      const map = host?.__maplibreMap;
      if (!map) return;
      map.fitBounds(
        [
          [swLon, swLat],
          [neLon, neLat],
        ],
        { padding: 80, duration: 0, maxZoom: 13 },
      );
    },
    { swLat, swLon, neLat, neLon },
  );
  await page.waitForTimeout(1500);
}

await page.goto(`${BASE}/`);
await page.waitForSelector(".network-map-host[data-map-init]");
await fitBox(40.58, -74.22, 40.66, -74.12);
await page.getByRole("button", { name: "Map layers" }).click();
await page.waitForSelector("#layers-panel");
await page.screenshot({ path: join(OUT, "layers-picker-natural-sort.png") });

await page.getByRole("button", { name: "Close layers" }).click();
await fitBox(40.6, -74.18, 40.64, -74.14);
await page.screenshot({ path: join(OUT, "map-sim4x-sim8x-lines.png") });

const geo = { latitude: 40.7359, longitude: -73.9905 };
await page.context().setGeolocation(geo);
await page.context().grantPermissions(["geolocation"]);
await page.route("**/api/routes/nearby?*", (route) =>
  route.fulfill({ json: { placeLabel: "Union Square", results: [] } }),
);
await page.route("**/api/geocode/stops?*", (route) =>
  route.fulfill({ json: { results: [] } }),
);
await page.route("**/api/geocode?*", (route) =>
  route.fulfill({
    json: { results: [{ label: "33 Sawyer Ave", lat: 40.608772, lon: -74.153263 }] },
  }),
);
const patternStopIds = ["s1", "s2", "board-bway", "s4", "board-park", "s6", "alight-sawyer"];
const planBase = {
  routeShortName: "SIM3C",
  directionId: 0,
  patternId: "shot",
  alightStopId: "alight-sawyer",
  alightStopName: "33 SAWYER AVE",
  alightLat: 40.608772,
  alightLon: -74.153263,
  walkFromMinutes: 5,
  rideMinutesEstimate: 40,
  waitSource: "live",
  nextArrivals: [],
  patternStopIds,
  pathCoords: [],
};
await page.route("**/api/trip/plan?*", (route) =>
  route.fulfill({
    json: {
      options: [
        {
          ...planBase,
          boardStopId: "board-bway",
          boardStopName: "BROADWAY/E 13 ST",
          boardLat: 40.7345,
          boardLon: -73.991,
          walkToMinutes: 4,
          waitMinutes: 1,
          totalMinutesEstimate: 50,
          pathStopIds: ["board-bway", "board-park", "alight-sawyer"],
        },
        {
          ...planBase,
          boardStopId: "board-park",
          boardStopName: "PARK AV S/E 22 ST",
          boardLat: 40.738,
          boardLon: -73.986,
          walkToMinutes: 10,
          waitMinutes: 9,
          totalMinutesEstimate: 58,
          pathStopIds: ["board-park", "alight-sawyer"],
        },
      ],
    },
  }),
);
await page.route("**/api/routes/*/vehicles", (route) =>
  route.fulfill({
    json: {
      vehicles: [
        {
          trackingState: "live",
          routeShortName: "SIM3C",
          directionId: 0,
          lat: 40.7348,
          lon: -73.9905,
          vehicleRef: "1644",
          nextStopId: "board-bway",
          minutesAway: 0.5,
          numberOfStopsAway: 0,
          occupancy: { summary: "Some Seats Available", raw: "fewSeatsAvailable" },
        },
        {
          trackingState: "live",
          routeShortName: "SIM3C",
          directionId: 0,
          lat: 40.732,
          lon: -73.992,
          vehicleRef: "1742",
          nextStopId: "s2",
          minutesAway: 4,
          numberOfStopsAway: 2,
          occupancy: { summary: "Many Seats Available", raw: "manySeatsAvailable" },
        },
      ],
    },
  }),
);
await page.route("**/api/vehicles", (route) =>
  route.fulfill({
    json: {
      asOf: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      source: "fixture",
      vehicles: [
        {
          route: "SIM33C",
          lineRef: "MTA NYCT_SIM33C",
          directionId: 0,
          lat: 40.74,
          lon: -73.99,
          bearing: null,
          occupancy: "Many Seats Available",
          id: "MTA NYCT_5511",
          nextStopId: "1",
          direction: null,
        },
      ],
      routes: ["SIM33C"],
    },
  }),
);

await page.goto(`${BASE}/plan`);
await page.getByLabel("To", { exact: true }).fill("33 Sawyer");
await page.getByRole("option", { name: /33 sawyer/i }).click();
await page.waitForSelector("[data-trip-route='SIM3C']", { timeout: 25_000 });
await page.waitForSelector(".plan-result__buses", { timeout: 15_000 });
await page.waitForTimeout(3000);
await page.screenshot({ path: join(OUT, "plan-union-square-33-sawyer.png") });

await browser.close();
console.log("Wrote screenshots to", OUT);