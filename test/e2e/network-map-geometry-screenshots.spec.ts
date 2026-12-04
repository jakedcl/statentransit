import { mkdirSync, readFileSync } from "node:fs";
import { test } from "@playwright/test";

const NETWORK_MAP_JSON = readFileSync(
  "src/data/gtfs-network-map.json",
  "utf8",
);
const ARTIFACT_DIR = "/opt/cursor/artifacts";

const VIEWS: Array<{
  name: string;
  lat: number;
  lon: number;
  zoom: number;
}> = [];
for (const zoom of [11, 13, 15] as const) {
  VIEWS.push(
    { name: `network-map-si-z${zoom}`, lat: 40.579, lon: -74.151, zoom },
    {
      name: `network-map-midtown-z${zoom}`,
      lat: 40.758,
      lon: -73.985,
      zoom,
    },
  );
}

test.describe("network map geometry screenshots", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/network/map", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: NETWORK_MAP_JSON,
      }),
    );
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({
        json: {
          asOf: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          source: "fixture",
          routes: [],
          vehicles: [],
        },
      }),
    );
  });

  test("390x844 at zoom 11/13/15 — Staten Island and Midtown", async ({
    page,
  }) => {
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.goto("/map");
    await page.waitForFunction(
      () => {
        const host = document.querySelector(
          ".network-map-host",
        ) as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };
        return Boolean(
          host?.offsetHeight > 200 &&
            host.__maplibreMap?.loaded() &&
            host.__maplibreMap.areTilesLoaded(),
        );
      },
      { timeout: 30_000 },
    );

    for (const view of VIEWS) {
      await page.evaluate(
        ({ lat, lon, zoom }) => {
          const host = document.querySelector(
            ".network-map-host",
          ) as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };
          host.__maplibreMap?.jumpTo({ center: [lon, lat], zoom, duration: 0 });
        },
        { lat: view.lat, lon: view.lon, zoom: view.zoom },
      );
      await page.waitForFunction(
        () => {
          const host = document.querySelector(
            ".network-map-host",
          ) as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };
          return Boolean(host?.__maplibreMap?.areTilesLoaded());
        },
        { timeout: 15_000 },
      );
      await page.waitForTimeout(400);
      await page.screenshot({
        path: `${ARTIFACT_DIR}/${view.name}.png`,
        fullPage: false,
      });
    }
  });
});