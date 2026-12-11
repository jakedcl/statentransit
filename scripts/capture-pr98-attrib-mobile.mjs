#!/usr/bin/env node
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const phase = process.argv[2] ?? "after";
const OUT = join("/opt/cursor/artifacts/ui-audit/pr98", phase);
const BASE = "http://127.0.0.1:4173";
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const SCHEDULE = JSON.parse(readFileSync("src/data/gtfs-schedule.json", "utf8"));
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

async function mock(page) {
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
    route.fulfill({ json: { fixtureMode: false } }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
});
await mock(page);
await page.goto(`${BASE}/`);
await page.waitForSelector(".maplibregl-ctrl-attrib", { timeout: 25_000 });
await page.waitForTimeout(500);
await page.screenshot({
  path: join(OUT, "attribution-collapsed-375x812.png"),
});
await browser.close();
console.log("Wrote", join(OUT, "attribution-collapsed-375x812.png"));