#!/usr/bin/env node
/**
 * PR screenshots for destination / direction subtitle readability (375×812).
 * Usage: npm run build && node scripts/capture-destination-readability-screenshots.mjs <suffix>
 * suffix: before | after (default after)
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const suffix = process.argv[2] === "before" ? "before" : "after";
const OUT = join("/opt/cursor/artifacts", "destination-readability-pr");
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173";
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

const NOW = () => new Date().toISOString();

const DEST = "SOHO HOUSTON ST via CHURCH ST";
const STOP_ID = "200535";
const STOP = {
  stopId: STOP_ID,
  name: "Victory Blvd / Mountainview Av",
  lat: 40.6149,
  lon: -74.1345,
};

function tomorrowFiveAmIso() {
  const d = new Date();
  const ny = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = Number(ny.find((p) => p.type === "year")?.value);
  const m = Number(ny.find((p) => p.type === "month")?.value);
  const day = Number(ny.find((p) => p.type === "day")?.value);
  const utc = new Date(Date.UTC(y, m - 1, day + 1, 10, 0, 0));
  return utc.toISOString();
}

function scheduledArrivals() {
  const t1 = tomorrowFiveAmIso();
  const t2 = new Date(new Date(t1).getTime() + 3_600_000).toISOString();
  const t3 = new Date(new Date(t1).getTime() + 7_200_000).toISOString();
  return [t1, t2, t3].map((aimedArrivalTime, index) => ({
    lineRef: "MTA NYCT_SIM3C",
    routeShortName: "SIM3C",
    directionId: 0,
    destinationName: DEST,
    expectedArrivalTime: null,
    aimedArrivalTime,
    minutesAway: 60 * (index + 20),
    distanceFromStopMeters: null,
    numberOfStopsAway: null,
    proximityText: null,
    occupancy: null,
    trackingState: "scheduled",
    vehicleRef: `sched-${index}`,
    tripId: `trip-sched-${index}`,
    schedulePunctuality: null,
    scheduleDeltaMinutes: null,
    observationAgeSeconds: null,
  }));
}

const monitoringPayload = {
  stopCode: STOP_ID,
  responseTimestamp: NOW(),
  fetchedAt: NOW(),
  arrivals: scheduledArrivals(),
  alerts: [],
};

const geo = {
  stops: {
    [STOP.stopId]: { name: STOP.name, lat: STOP.lat, lon: STOP.lon },
  },
  routeDirectionStops: { SIM3C: { "0": [STOP.stopId], "1": [STOP.stopId] } },
  routeDirectionBoardStops: { SIM3C: { "0": [STOP.stopId], "1": [STOP.stopId] } },
  routeDirectionAlightStops: { SIM3C: { "0": [STOP.stopId], "1": [STOP.stopId] } },
  routeDirectionPatterns: {},
};

async function wireCommon(page) {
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
      json: { asOf: NOW(), fetchedAt: NOW(), source: "fixture", vehicles: [], routes: [] },
    }),
  );
  await page.route("**/api/gtfs/geo*", (route) => route.fulfill({ json: geo }));
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({ json: { [STOP_ID]: monitoringPayload } }),
  );
  await page.route(`**/api/stops/${STOP_ID}/monitoring*`, (route) =>
    route.fulfill({ json: monitoringPayload }),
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
              { stopId: STOP.stopId, name: STOP.name },
              { stopId: "999001", name: "CENTRAL PARK SOUTH / 6 AV" },
            ],
          },
          {
            directionId: 1,
            directionLabel: "To Staten Island",
            stops: [
              { stopId: "999002", name: "CASTLETON AV / JEWETT AV" },
              { stopId: STOP.stopId, name: STOP.name },
            ],
          },
        ],
      },
    }),
  );
  await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
  await page.route(`**/api/stops/${STOP_ID}`, (route) =>
    route.fulfill({
      json: {
        id: STOP_ID,
        code: STOP_ID,
        name: STOP.name,
        lat: STOP.lat,
        lon: STOP.lon,
        direction: null,
        routes: [{ id: "1", shortName: "SIM3C", longName: "", color: null, textColor: null }],
      },
    }),
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});

await wireCommon(page);
await page.addInitScript(() => {
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({ lat: 40.615, lon: -74.134, at: new Date().toISOString() }),
  );
});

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

await page.goto(`${BASE}/`);
await page.waitForSelector(".stop-card--arrivals", { timeout: 30_000 });
await page.waitForTimeout(400);
await page.screenshot({
  path: join(OUT, `home-scheduled-dest-${suffix}-375x812.png`),
  fullPage: false,
});

await page.goto(`${BASE}/stop/${STOP_ID}`);
await page.waitForSelector(".stop-card--arrivals", { timeout: 30_000 });
await page.waitForTimeout(400);
await page.screenshot({
  path: join(OUT, `stop-scheduled-dest-${suffix}-375x812.png`),
  fullPage: false,
});

await page.goto(`${BASE}/route/SIM3C`);
await page.waitForSelector(".route-direction", { timeout: 30_000 });
await page.waitForTimeout(400);
await page.screenshot({
  path: join(OUT, `route-direction-subtitles-${suffix}-375x812.png`),
  fullPage: false,
});

await browser.close();
console.log(`Wrote ${suffix} screenshots to ${OUT}`);