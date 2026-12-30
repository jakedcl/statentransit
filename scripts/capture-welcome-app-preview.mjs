#!/usr/bin/env node
/**
 * Real SimBus home UI for the welcome page (375×812). Commits to client/public/.
 * Usage: npm run build && npx vite preview --host 127.0.0.1 --port 4173 &
 *        node scripts/capture-welcome-app-preview.mjs
 */
import { chromium } from "playwright";
import { readFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "client/public/welcome-app-preview.png");
const dataDir = join(root, "client/public/data");
const baseUrl = (process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173").replace(/\/$/, "");

const schedule = JSON.parse(
  readFileSync(join(root, "src/data/gtfs-schedule.json"), "utf8"),
);
const geoJson = {
  stops: schedule.stops ?? {},
  routeDirectionStops: schedule.routeDirectionStops ?? {},
  routeDirectionBoardStops: schedule.routeDirectionBoardStops ?? {},
  routeDirectionAlightStops: schedule.routeDirectionAlightStops ?? {},
  routeDirectionPatterns: schedule.routeDirectionPatterns ?? {},
};

function dataFileBody(prefix) {
  const name = readdirSync(dataDir).find((f) => f.startsWith(prefix));
  if (!name) throw new Error(`missing ${prefix}* under client/public/data (run npm run build)`);
  return readFileSync(join(dataDir, name), "utf8");
}

const mapBody = dataFileBody("network-map-");
const linesBody = dataFileBody("network-lines-");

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
    observationAgeSeconds: 12,
  };
}

/** Positions on drawn SIM corridors near the saved user location (Watchogue); keeps badges on route lines. */
const vehicles = [
  { route: "SIM3C", directionId: 0, lat: 40.61528, lon: -74.13408, bearing: null, id: "w-preview-3c" },
  { route: "SIM3", directionId: 0, lat: 40.61506, lon: -74.13386, bearing: null, id: "w-preview-3" },
  { route: "SIM31", directionId: 1, lat: 40.61482, lon: -74.13359, bearing: null, id: "w-preview-31" },
].map((v) => ({
  ...v,
  lineRef: `MTA NYCT_${v.route}`,
  occupancy: null,
  vehicleRef: v.id,
  direction: null,
  nextStopId: null,
}));

function boardMonitoring(ids) {
  return Object.fromEntries(
    ids.map((id) => [
      id,
      {
        stopCode: id,
        responseTimestamp: NOW(),
        fetchedAt: NOW(),
        arrivals:
          id === "200535"
            ? [
                arrival("SIM8", 3, "MIDTOWN VIA MADISON AV"),
                arrival("SIM3C", 11, "MIDTOWN VIA N GANNON AV"),
              ]
            : [arrival("SIM8", 14, "PORT RICHMOND via WATCHOGUE RD")],
        alerts: [],
      },
    ]),
  );
}

async function wireMocks(page) {
  await page.route("**/data/network-map-*.json", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/data/network-lines-*.json", (route) =>
    route.fulfill({ body: linesBody, contentType: "application/json" }),
  );
  await page.route("**/data/gtfs-geo-*.json", (route) =>
    route.fulfill({ json: geoJson }),
  );
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ body: linesBody, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/gtfs/geo*", (route) => route.fulfill({ json: geoJson }));
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false, scheduleReliable: true } }),
  );
  await page.route("**/api/routes/status*", (route) =>
    route.fulfill({ json: { scheduleReliable: true, routes: [] } }),
  );
  await page.route("**/api/live/board?*", (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    const now = NOW();
    return route.fulfill({
      json: {
        asOf: now,
        vehicles,
        vehiclesFetchedAt: now,
        feedStatus: "ok",
        monitoring: boardMonitoring(ids),
        activeRoutes: ["SIM3", "SIM3C", "SIM31", "SIM8"],
      },
    });
  });
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: { asOf: NOW(), fetchedAt: NOW(), feedStatus: "ok", vehicles, routes: ["SIM8"] },
    }),
  );
  await page.route("**/api/stops/monitoring?*", (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    return route.fulfill({ json: boardMonitoring(ids) });
  });
}

mkdirSync(dirname(OUT), { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});

await wireMocks(page);
await page.addInitScript(() => {
  localStorage.setItem("st.welcomeSeen", "1");
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString(), source: "gps" }),
  );
});

await page.goto(`${baseUrl}/`);
await page.waitForSelector(".stop-card--arrivals", { timeout: 45_000 });
await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 45_000 });
await page.waitForFunction(
  () => document.querySelectorAll(".bus-marker-root").length >= 3,
  { timeout: 25_000 },
);
await page.waitForFunction(
  () => {
    const pad = 40;
    const map = document.querySelector(".shell-map");
    if (!map) return false;
    const mr = map.getBoundingClientRect();
    const roots = [...document.querySelectorAll(".bus-marker-root")];
    if (roots.length < 2) return false;
    return roots.every((el) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      return (
        cx > mr.left + pad &&
        cx < mr.right - pad &&
        cy > mr.top + pad &&
        cy < mr.bottom - pad
      );
    });
  },
  { timeout: 20_000 },
);
await page.waitForTimeout(1200);

await page.screenshot({ path: OUT, fullPage: false, type: "png" });
await browser.close();
console.log("Wrote", OUT);