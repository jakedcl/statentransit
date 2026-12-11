#!/usr/bin/env node
/**
 * 375×812 screenshots: home nearby list + map with nearby radius ring.
 * Usage: npm run build && node scripts/capture-nearby-ring-screenshots.mjs [out-prefix]
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "/opt/cursor/artifacts";
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173";
const prefix = process.argv[2] ?? "after";
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

const USER = { lat: 40.6149, lon: -74.1345 };
const STOPS = [
  {
    stopId: "200535",
    name: "Victory Blvd / Mountainview Av",
    lat: 40.6164,
    lon: -74.1331,
  },
  {
    stopId: "200536",
    name: "Victory Blvd / Signs Rd",
    lat: 40.6172,
    lon: -74.1316,
  },
];

function gtfsGeoPayload() {
  const stops = {};
  for (const row of STOPS) {
    stops[row.stopId] = { name: row.name, lat: row.lat, lon: row.lon };
  }
  const routeDirectionStops = {
    SIM3C: { "0": STOPS.map((s) => s.stopId) },
  };
  return {
    stops,
    routeDirectionStops,
    routeDirectionBoardStops: routeDirectionStops,
    routeDirectionAlightStops: routeDirectionStops,
    routeDirectionPatterns: {},
  };
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 375, height: 812 } });

await page.addInitScript((loc) => {
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({
      lat: loc.lat,
      lon: loc.lon,
      at: new Date().toISOString(),
    }),
  );
}, USER);

await page.route("**/api/health", (route) =>
  route.fulfill({ json: { fixtureMode: true, scheduleReliable: true } }),
);
await page.route("**/api/gtfs/geo", (route) =>
  route.fulfill({ json: gtfsGeoPayload() }),
);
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
      vehicles: [],
      routes: [],
    },
  }),
);
await page.route("**/api/routes/status*", (route) =>
  route.fulfill({ json: { asOf: new Date().toISOString(), routes: [] } }),
);
await page.route("**/api/stops/monitoring?*", (route) =>
  route.fulfill({
    json: Object.fromEntries(
      STOPS.map((s) => [s.stopId, { arrivals: [], alerts: [] }]),
    ),
  }),
);

await page.goto(`${BASE}/`);
await page.waitForSelector(".arrivals-stop-list .stop-card", { timeout: 30_000 });
await page.waitForSelector(".network-map-host[data-map-init]");
await page.waitForTimeout(1200);

await page.screenshot({
  path: join(OUT, `${prefix}-home-nearby-375x812.png`),
  fullPage: false,
});

await page.evaluate(() => {
  const shell = document.querySelector(".shell");
  shell?.style.setProperty("--sheet-h", "56px");
});
await page.waitForTimeout(400);
await page.evaluate((center) => {
  const host = document.querySelector(".network-map-host");
  const map = host?.__maplibreMap;
  if (map) {
    map.jumpTo({ center: [center.lon, center.lat], zoom: 12.15, duration: 0 });
    map.triggerRepaint();
  }
}, USER);
await page.waitForFunction(() => {
  const host = document.querySelector(".network-map-host");
  const map = host?.__maplibreMap;
  return Boolean(map?.getLayer?.("nearby-radius-line"));
}, undefined, { timeout: 15_000 }).catch(() => undefined);
await page.waitForTimeout(1200);

const mapHost = page.locator(".network-map-host");
const mapBox = await mapHost.boundingBox();
if (mapBox) {
  await page.screenshot({
    path: join(OUT, `${prefix}-map-nearby-ring-375x812.png`),
    clip: {
      x: mapBox.x,
      y: mapBox.y,
      width: Math.min(mapBox.width, 375),
      height: Math.min(mapBox.height, 500),
    },
  });
} else {
  await page.screenshot({
    path: join(OUT, `${prefix}-map-nearby-ring-375x812.png`),
    fullPage: false,
  });
}

await browser.close();
console.log(`Wrote ${prefix}-home-nearby-375x812.png and ${prefix}-map-nearby-ring-375x812.png to ${OUT}`);