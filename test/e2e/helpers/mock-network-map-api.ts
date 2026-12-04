import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

const FULL_JSON = readFileSync("src/data/gtfs-network-map.json", "utf8");
const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");

const full = JSON.parse(FULL_JSON) as Record<string, unknown>;
const slim = {
  builtAt: full.builtAt,
  routeCount: full.routeCount,
  routes: full.routes,
  stops: full.stops,
  linesEtag: (JSON.parse(LINES_JSON) as { etag?: string }).etag,
  geometry: full.geometry,
};

/** Mock slim /api/network/map + precomputed /api/network/lines for e2e. */
export async function mockNetworkMapApi(page: Page, mapBody?: string) {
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