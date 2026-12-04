import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const LINES = JSON.parse(
  readFileSync("src/data/network-map-lines.json", "utf8"),
) as {
  directionShapes: Record<string, Record<string, [number, number][]>>;
};

test("route page Map tab uses MapLibre lines and buses at 390x844", async ({
  page,
}) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);

  const poly = LINES.directionShapes.SIM3C["0"];
  const [lat, lon] = poly[Math.floor(poly.length / 3)];

  await page.route("**/api/routes/SIM3C/vehicles", (route) =>
    route.fulfill({
      json: {
        lineRef: "MTA NYCT_SIM3C",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        vehicles: [
          {
            vehicleRef: "route-map-bus",
            lineRef: "MTA NYCT_SIM3C",
            routeShortName: "SIM3C",
            directionId: 0,
            destinationName: "Midtown",
            lat,
            lon,
            bearing: 99,
            currentStopName: "Sample",
            numberOfStopsAway: 2,
            distanceFromStopMeters: 100,
            proximityText: null,
            occupancy: null,
            trackingState: "live",
            observationAgeSeconds: 10,
          },
        ],
        alerts: [],
      },
    }),
  );
  await page.route("**/api/alerts*", (route) =>
    route.fulfill({ json: { alerts: [] } }),
  );
  await page.route("**/api/routes/SIM3C/layout", (route) =>
    route.fulfill({
      json: {
        routeShortName: "SIM3C",
        directions: [],
      },
    }),
  );

  await page.goto("/route/SIM3C");
  await page.getByRole("tab", { name: "Map" }).click();

  const mapHost = page.locator(".route-map-host");
  await expect(mapHost).toHaveAttribute("data-map-lines", "maplibre", {
    timeout: 45_000,
  });
  await expect(mapHost).toHaveAttribute("data-map-init", "route");
  await expect(page.locator(".maplibregl-canvas").first()).toBeVisible();
  await expect(page.locator(".bus-marker")).toHaveCount(1, {
    timeout: 15_000,
  });

  await page.waitForFunction(
    () => {
      const host = document.querySelector(".route-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      };
      const map = host?.__maplibreMap;
      if (!map?.loaded?.()) return false;
      const layers = [
        "network-line-solid",
        "network-line-shared",
        "network-chevrons",
        "network-chevrons-bi",
      ].filter((id) => map.getLayer(id));
      const feats = map.queryRenderedFeatures(undefined, { layers });
      const routes = new Set(
        feats
          .map((f) => f.properties?.route)
          .filter((r): r is string => typeof r === "string"),
      );
      return routes.size === 1 && routes.has("SIM3C");
    },
    { timeout: 20_000 },
  );

  await page.waitForTimeout(400);

  await page.screenshot({
    path: `${ARTIFACT_DIR}/route-sim3c-map-tab-390.png`,
    fullPage: false,
  });
});