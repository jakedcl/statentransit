import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops } from "./helpers/mock-network-map-api";
import { JSON_FETCH_TIMEOUT_MS } from "../../client/lib/api";

test("hung monitoring batch shows an error instead of endless skeletons", async ({ page }) => {
  test.setTimeout(JSON_FETCH_TIMEOUT_MS + 20_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.resetGeoCache", "1");
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6087,
        lon: -74.153,
        at: new Date().toISOString(),
      }),
    );
  });
  await mockGtfsGeoNearbyStops(page, [
    {
      stopId: "200535",
      name: "Victory Blvd / Stop",
      lat: 40.6087,
      lon: -74.153,
    },
  ]);
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [] } }),
  );
    await page.route("**/api/live/board?*", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        vehicles: [],
        vehiclesFetchedAt: new Date().toISOString(),
        feedStatus: "ok",
        monitoring: {},
        activeRoutes: [],
      },
    }),
  );

await page.route("**/api/stops/monitoring?*", async () => {
    await new Promise(() => {
      /* hang */
    });
  });

  await page.goto("/");
  await expect(page.locator(".arrivals-skeleton")).toHaveCount(1);
  await expect(page.getByText("Arrivals didn’t load.")).toBeVisible({
    timeout: JSON_FETCH_TIMEOUT_MS + 10_000,
  });
});