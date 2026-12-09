import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

const FULL_JSON = readFileSync("src/data/gtfs-network-map.json", "utf8");
const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");

const SCHEDULE_JSON = readFileSync("src/data/gtfs-schedule.json", "utf8");
const schedule = JSON.parse(SCHEDULE_JSON) as Record<string, unknown>;

const full = JSON.parse(FULL_JSON) as Record<string, unknown>;
const slim = {
  builtAt: full.builtAt,
  routeCount: full.routeCount,
  routes: full.routes,
  stops: full.stops,
  linesEtag: (JSON.parse(LINES_JSON) as { etag?: string }).etag,
  geometry: full.geometry,
};

/** GTFS stop catalog for client-side nearby stop lookup. */
export async function mockGtfsGeoApi(page: Page) {
  await page.route("**/api/gtfs/geo", (route) =>
    route.fulfill({
      json: {
        stops: schedule.stops ?? {},
        routeDirectionStops: schedule.routeDirectionStops ?? {},
        routeDirectionPatterns: schedule.routeDirectionPatterns ?? {},
      },
    }),
  );
}

/** Mock slim /api/network/map + precomputed /api/network/lines for e2e. */
export async function mockNetworkMapApi(page: Page, mapBody?: string) {
  await mockGtfsGeoApi(page);
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: LINES_JSON,
    }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: mapBody ?? JSON.stringify(slim),
    }),
  );
}

export async function mockNetworkMapLinesOnly(page: Page) {
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: LINES_JSON,
    }),
  );
}

export { FULL_JSON as NETWORK_MAP_FULL_JSON, LINES_JSON as NETWORK_MAP_LINES_JSON };
type LineFeature = {
  properties: { route: string; dir: number };
  geometry:
    | { type: "LineString"; coordinates: [number, number][] }
    | { type: "MultiLineString"; coordinates: [number, number][][] };
};

/** [lat, lon] polyline for one route-direction from the committed lines artifact. */
export function routeDirectionShape(route: string, dir: 0 | 1): [number, number][] {
  const lines = JSON.parse(LINES_JSON) as { lines: { features: LineFeature[] } };
  const f = lines.lines.features.find(
    (x) => x.properties.route === route && x.properties.dir === dir,
  );
  if (!f) throw new Error(`no line for ${route}:${dir}`);
  const runs =
    f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates;
  return runs.flat().map(([lon, lat]) => [lat, lon]);
}
