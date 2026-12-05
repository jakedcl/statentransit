import { mkdirSync } from "node:fs";
import { test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const PREVIEW_BASE =
  process.env.MATCHED_MAP_BASE ??
  "https://map-matched-corridors-statentransit.statentransit.workers.dev";

const VIEWS = [
  {
    name: "matched-battery-park-z16",
    lat: 40.7048,
    lon: -74.0136,
    zoom: 16,
  },
  { name: "matched-city-hall-z16", lat: 40.7126, lon: -74.0065, zoom: 16 },
  {
    name: "matched-madison-sq-z16",
    lat: 40.7412,
    lon: -73.989,
    zoom: 16,
  },
  {
    name: "matched-port-authority-z16",
    lat: 40.7569,
    lon: -73.9905,
    zoom: 16,
  },
  {
    name: "matched-holland-canal-nyc-z16",
    lat: 40.7198,
    lon: -74.0062,
    zoom: 16,
  },
  {
    name: "matched-battery-pearl-state-z17",
    lat: 40.7048,
    lon: -74.0136,
    zoom: 17,
  },
  {
    name: "matched-no-gray-tiles-z19",
    lat: 40.71125,
    lon: -74.00675,
    zoom: 19,
  },
] as const;

test.describe("matched corridor map screenshots", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    if (PREVIEW_BASE.includes("127.0.0.1")) {
      await mockNetworkMapApi(page);
    }
  });

  test("390x844 zoom 16–19 Manhattan / tunnel corridors", async ({ page }) => {
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    const mapPath = PREVIEW_BASE.includes("127.0.0.1") ? "/map" : "/map";
    await page.goto(`${PREVIEW_BASE}${mapPath}`);
    await page.waitForFunction(
      () =>
        document
          .querySelector(".network-map-host")
          ?.getAttribute("data-map-lines") === "maplibre",
      { timeout: 60_000 },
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
      await page.waitForTimeout(700);
      await page.waitForFunction(
        () => {
          const m = (
            document.querySelector(".network-map-host") as HTMLElement & {
              __maplibreMap?: import("maplibre-gl").Map;
            }
          )?.__maplibreMap;
          return Boolean(m?.areTilesLoaded?.());
        },
        { timeout: 20_000 },
      );
      await page.screenshot({
        path: `${ARTIFACT_DIR}/${view.name}.png`,
        fullPage: false,
      });
    }
  });
});