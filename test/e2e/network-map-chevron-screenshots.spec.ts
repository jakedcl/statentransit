import { mkdirSync } from "node:fs";
import { test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

const VIEWS = [
  { name: "chevrons-lower-manhattan-z14", lat: 40.708, lon: -74.013, zoom: 14 },
  { name: "chevrons-lower-manhattan-z15", lat: 40.708, lon: -74.013, zoom: 15 },
  { name: "chevrons-midtown-z14", lat: 40.758, lon: -73.985, zoom: 14 },
  { name: "chevrons-midtown-z15", lat: 40.758, lon: -73.985, zoom: 15 },
  { name: "chevrons-staten-island-z14", lat: 40.579, lon: -74.151, zoom: 14 },
  { name: "chevrons-staten-island-z15", lat: 40.579, lon: -74.151, zoom: 15 },
];

test.describe("network map chevron screenshots", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockNetworkMapApi(page);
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

  test("390x844 zoom 14–15 lower Manhattan, Midtown, Staten Island", async ({
    page,
  }) => {
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.goto("/map");
    await page.waitForFunction(
      () => {
        const host = document.querySelector(".network-map-host");
        const m = (
          host as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map }
        )?.__maplibreMap;
        return Boolean(
          host?.getAttribute("data-map-lines") === "maplibre" &&
            m?.loaded?.() &&
            m.getLayer("network-chevrons"),
        );
      },
      { timeout: 45_000 },
    );

    for (const view of VIEWS) {
      await page.evaluate(
        ({ lat, lon, zoom }) => {
          const host = document.querySelector(
            ".network-map-host",
          ) as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };
          host.__maplibreMap?.jumpTo({ center: [lon, lat], zoom, duration: 0 });
        },
        view,
      );
      await page.waitForTimeout(600);
      await page.waitForFunction(
        () => {
          const m = (
            document.querySelector(".network-map-host") as HTMLElement & {
              __maplibreMap?: import("maplibre-gl").Map;
            }
          )?.__maplibreMap;
          return Boolean(m?.areTilesLoaded());
        },
        { timeout: 15_000 },
      );
      await page.screenshot({
        path: `${ARTIFACT_DIR}/${view.name}.png`,
        fullPage: false,
      });
    }
  });
});