#!/usr/bin/env node
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "/opt/cursor/artifacts/ui-audit/pr6";
mkdirSync(OUT, { recursive: true });
const BASE = "http://127.0.0.1:4173";

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

const SCHEDULE = JSON.parse(readFileSync("src/data/gtfs-schedule.json", "utf8"));

const NEARBY_STOPS = [
  {
    stopId: "200535",
    name: "VICTORY BLVD/MOUNTAINVIEW AV",
    lat: 40.6149,
    lon: -74.1345,
  },
  {
    stopId: "203614",
    name: "BROADWAY/E 13 ST",
    lat: 40.6155,
    lon: -74.135,
  },
];

function gtfsGeoPayloadForNearbyStops(rows) {
  const stops = {};
  for (const row of rows) {
    stops[row.stopId] = { name: row.name, lat: row.lat, lon: row.lon };
  }
  const dir = "0";
  const routeDirectionStops = {
    SIM3C: { [dir]: rows.map((r) => r.stopId) },
  };
  return {
    stops,
    routeDirectionStops,
    routeDirectionBoardStops: routeDirectionStops,
    routeDirectionAlightStops: routeDirectionStops,
    routeDirectionPatterns: {},
  };
}

async function mockMap(page) {
  await page.route("**/api/gtfs/geo", (route) =>
    route.fulfill({
      json: {
        stops: SCHEDULE.stops ?? {},
        routeDirectionStops: SCHEDULE.routeDirectionStops ?? {},
        routeDirectionBoardStops: SCHEDULE.routeDirectionBoardStops ?? {},
        routeDirectionAlightStops: SCHEDULE.routeDirectionAlightStops ?? {},
        routeDirectionPatterns: SCHEDULE.routeDirectionPatterns ?? {},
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
    route.fulfill({ json: { fixtureMode: true } }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        routes: [
          "SIM1",
          "SIM3C",
          "SIM8",
          "SIM22",
          "SIM23",
          "SIM33C",
          "SIM4",
          "SIM34",
        ],
        vehicles: [
          { id: "bus-1", route: "SIM22", lat: 40.58, lon: -74.15, directionId: 0 },
          { id: "bus-2", route: "SIM3C", lat: 40.59, lon: -74.14, directionId: 0 },
        ],
      },
    }),
  );
}

async function mockHomeArrivals(page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6149,
        lon: -74.1345,
        at: new Date().toISOString(),
      }),
    );
  });
  await page.route("**/api/gtfs/geo", (route) =>
    route.fulfill({ json: gtfsGeoPayloadForNearbyStops(NEARBY_STOPS) }),
  );
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({
      json: {
        "200535": {
          arrivals: [
            {
              routeShortName: "SIM3C",
              destinationName: "MIDTOWN",
              minutesAway: 5,
              vehicleRef: "a",
              trackingState: "live",
            },
          ],
          alerts: [],
        },
        "203614": { arrivals: [], alerts: [] },
      },
    }),
  );
}

async function touchSwipe(page, fromX, fromY, toX, toY, steps = 10) {
  await page.evaluate(
    ({ fromX, fromY, toX, toY, steps }) => {
      const target = document.elementFromPoint(fromX, fromY);
      if (!target) throw new Error("no target at drag start");
      const emit = (type, x, y) => {
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
            pointerId: 1,
            pointerType: "touch",
            isPrimary: true,
            buttons: type === "pointerup" ? 0 : 1,
          }),
        );
      };
      emit("pointerdown", fromX, fromY);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        emit("pointermove", fromX + (toX - fromX) * t, fromY + (toY - fromY) * t);
      }
      emit("pointerup", toX, toY);
    },
    { fromX, fromY, toX, toY, steps },
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
await mockMap(page);
await mockHomeArrivals(page);
await page.goto(`${BASE}/`);
await page.waitForSelector(".maplibregl-canvas", { timeout: 25_000 });
await page.waitForSelector(".stop-card--arrivals", { timeout: 20_000 });

const dragTargets = [
  { file: "sheet-drag-search-row-375x812.png", selector: ".arrivals-panel-chrome" },
  { file: "sheet-drag-stop-card-375x812.png", selector: ".stop-card--arrivals" },
  {
    file: "sheet-drag-refresh-button-375x812.png",
    selector: ".stop-card--arrivals button[aria-label='Refresh arrivals']",
  },
];

for (const { file, selector } of dragTargets) {
  await page.goto(`${BASE}/`);
  await page.waitForSelector(selector, { timeout: 20_000 });
  const el = page.locator(selector).first();
  const box = await el.boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await touchSwipe(page, x, y, x, y - 280, 10);
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(OUT, file) });
}

await page.addInitScript(() => {
  localStorage.setItem(
    "st.favoriteRoutes",
    JSON.stringify(["SIM1", "SIM3C", "SIM23", "SIM33C"]),
  );
});
await page.goto(`${BASE}/`);
await page.waitForSelector(".maplibregl-canvas", { timeout: 25_000 });
await page.getByRole("button", { name: "Map layers" }).click();
await page.waitForSelector("#layers-panel");
await page.setViewportSize({ width: 375, height: 667 });
await page.waitForTimeout(400);
await page.screenshot({
  path: join(OUT, "layers-panel-favorites-375x667.png"),
});

await browser.close();
console.log("Wrote pr6 capture frames to", OUT);