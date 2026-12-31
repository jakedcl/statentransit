import { readFileSync } from "node:fs";
import type { Page, Route } from "@playwright/test";
import { GTFS_DIRECTION_ID, type CommuteDirection } from "../../../config/favorites.ts";

const FULL_JSON = readFileSync("src/data/gtfs-network-map.json", "utf8");
const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");

const SCHEDULE_JSON = readFileSync("src/data/gtfs-schedule.json", "utf8");
const schedule = JSON.parse(SCHEDULE_JSON) as Record<string, unknown>;
const GEO_JSON = readFileSync("src/data/gtfs-geo-static.json", "utf8");
const geoStatic = JSON.parse(GEO_JSON) as { agencies?: unknown };

const full = JSON.parse(FULL_JSON) as Record<string, unknown>;
const slim = {
  builtAt: full.builtAt,
  routeCount: full.routeCount,
  routes: full.routes,
  stops: full.stops,
  linesEtag: (JSON.parse(LINES_JSON) as { etag?: string }).etag,
  geometry: full.geometry,
};

export type MockNearbyStopRow = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
};

const MOCK_NEARBY_ROUTE_POOL = [
  "SIM3C",
  "SIM1",
  "SIM33",
  "SIM34",
  "SIM3",
  "SIM3X",
  "SIM4",
  "SIM4X",
  "SIM4C",
  "SIM22",
  "SIM1C",
  "SIM33C",
] as const;

/** Minimal GTFS geo payload so client-side nearby resolves exactly these stops. */
export function gtfsGeoPayloadForNearbyStops(
  rows: MockNearbyStopRow[],
  commute: CommuteDirection = "to_city",
  routeForStopId?: Record<string, string | string[]>,
) {
  const stops: Record<string, { name: string; lat: number; lon: number }> = {};
  for (const row of rows) {
    stops[row.stopId] = { name: row.name, lat: row.lat, lon: row.lon };
  }
  // The app reads a line's direction from where it ends, so every line gets a last stop there.
  const terminal =
    commute === "to_city" ? { lat: 40.7549, lon: -73.984 } : { lat: 40.5083, lon: -74.2355 };
  stops["mock-terminal"] = { name: "LAST STOP", ...terminal };
  const dir = String(GTFS_DIRECTION_ID[commute]);
  const routeDirectionStops: Record<string, Record<string, string[]>> = {};
  rows.forEach((row, index) => {
    const routesRaw =
      routeForStopId?.[row.stopId] ??
      MOCK_NEARBY_ROUTE_POOL[index % MOCK_NEARBY_ROUTE_POOL.length];
    const routes = Array.isArray(routesRaw) ? routesRaw : [routesRaw];
    for (const route of routes) {
      routeDirectionStops[route] ??= { [dir]: [] };
      routeDirectionStops[route][dir].push(row.stopId);
    }
  });
  return {
    stops,
    routeDirectionStops,
    routeDirectionBoardStops: routeDirectionStops,
    routeDirectionAlightStops: routeDirectionStops,
    routeDirectionPatterns: Object.fromEntries(
      Object.entries(routeDirectionStops).map(([route, byDir]) => [
        route,
        { [dir]: [{ patternId: "mock", stopIds: [...byDir[dir], "mock-terminal"] }] },
      ]),
    ),
  };
}

export async function mockGtfsGeoNearbyStops(
  page: Page,
  rows: MockNearbyStopRow[],
  commute: CommuteDirection = "to_city",
  routeForStopId?: Record<string, string | string[]>,
) {
  const json = gtfsGeoPayloadForNearbyStops(rows, commute, routeForStopId);
  await page.route("**/api/gtfs/geo", (route) => route.fulfill({ json }));
  await page.route("**/data/gtfs-geo-*.json", (route) => route.fulfill({ json }));
}

/** GTFS stop catalog for client-side nearby stop lookup. */
export async function mockGtfsGeoApi(page: Page) {
  const geoJson = {
    stops: schedule.stops ?? {},
    routeDirectionStops: schedule.routeDirectionStops ?? {},
    routeDirectionBoardStops: schedule.routeDirectionBoardStops ?? {},
    routeDirectionAlightStops: schedule.routeDirectionAlightStops ?? {},
    routeDirectionPatterns: schedule.routeDirectionPatterns ?? {},
    agencies: geoStatic.agencies ?? {},
  };
  await page.route("**/api/gtfs/geo", (route) => route.fulfill({ json: geoJson }));
  await page.route("**/data/gtfs-geo-*.json", (route) => route.fulfill({ json: geoJson }));
}

export function defaultLiveBoardJson(
  monitoring: Record<string, unknown> = {},
) {
  return {
    asOf: new Date().toISOString(),
    vehicles: [],
    vehiclesFetchedAt: new Date().toISOString(),
    feedStatus: "ok",
    monitoring,
    activeRoutes: [],
  };
}

/** Home arrivals poll (`/api/live/board`); still mocks legacy batch URL for older tests. */
/** Override `/api/live/board` vehicles feed (home map uses live board, not `/api/vehicles`). */
export async function stubLiveBoardVehicles(
  page: Page,
  options: {
    vehicles?: unknown[];
    feedStatus?: string;
    delayMs?: number;
    error?: string;
  } = {},
) {
  let requests = 0;
  const fulfillVehiclesFeed = async (route: Route) => {
    requests++;
    if (options.delayMs) {
      await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    }
    const base = defaultLiveBoardJson();
    const feedStatus = options.feedStatus ?? base.feedStatus;
    const vehicles = options.vehicles ?? base.vehicles;
    const fetchedAt = new Date().toISOString();
    await route.fulfill({
      json: {
        ...base,
        vehicles,
        feedStatus,
        error: options.error,
        fetchedAt,
      },
    });
  };
  await page.route("**/api/live/board?*", fulfillVehiclesFeed);
  // Location-off home still polls `/api/vehicles` (live board only runs with nearby coords).
  await page.route("**/api/vehicles", fulfillVehiclesFeed);
  return {
    get requests() {
      return requests;
    },
  };
}

export async function mockLiveBoardApi(
  page: Page,
  monitoring: Record<string, unknown> = {},
) {
  const json = defaultLiveBoardJson(monitoring);
  await page.route("**/api/live/board?*", (route) => route.fulfill({ json }));
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        vehicles: [],
        fetchedAt: new Date().toISOString(),
        feedStatus: "ok",
      },
    }),
  );
}

/** Same batch monitoring JSON for legacy `/api/stops/monitoring` and `/api/live/board`. */
export async function routeArrivalsPollBatchStatic(
  page: Page,
  monitoring: Record<string, unknown>,
) {
  await routeArrivalsPollBatch(page, () => monitoring);
}

export async function routeArrivalsPollBatch(
  page: Page,
  buildMonitoring: (stopIds: string[]) => Record<string, unknown>,
  hooks?: {
    onLegacyBatch?: () => void;
    onLiveBoard?: () => void;
    liveBoardExtra?: (stopIds: string[]) => Record<string, unknown>;
  },
) {
  await page.route("**/api/stops/monitoring?*", (route) => {
    hooks?.onLegacyBatch?.();
    const ids =
      new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    return route.fulfill({ json: buildMonitoring(ids) });
  });
  await page.route("**/api/live/board?*", (route) => {
    hooks?.onLiveBoard?.();
    const ids =
      new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    return route.fulfill({
      json: {
        ...defaultLiveBoardJson(buildMonitoring(ids)),
        ...(hooks?.liveBoardExtra?.(ids) ?? {}),
      },
    });
  });
}

/** Mock slim /api/network/map + precomputed /api/network/lines for e2e. */
export async function mockNetworkMapApi(page: Page, mapBody?: string) {
  await mockGtfsGeoApi(page);
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false, scheduleReliable: true } }),
  );
  // Location-off home asks which lines are scheduled. Preview has no Worker, so
  // an unmocked 404 trips the busy banner and shifts the location menu.
  await page.route("**/api/routes/active*", (route) =>
    route.fulfill({ json: { routes: [] } }),
  );
  // Live board only covers the first 12 stops. Extra nearby stops fall through
  // to this batch URL, and preview has no Worker to answer it.
  await page.route("**/api/stops/monitoring?*", (route) => route.fulfill({ json: {} }));
  await mockLiveBoardApi(page);
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: LINES_JSON,
    }),
  );
  const mapBodyResolved = mapBody ?? JSON.stringify(slim);
  await page.route("**/api/network/map", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: mapBodyResolved,
    }),
  );
  await page.route("**/data/network-map-*.json", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: mapBodyResolved,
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
  await page.route("**/data/network-lines-*.json", (route) =>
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