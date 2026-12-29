import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.describe("travel direction filter (mobile)", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("persisted direction lights the map bar and Both clears it", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
      );
      localStorage.setItem("statentransit.travelDirectionFilter", "to_staten_island");
    });
    await mockGtfsGeoNearbyStops(
      page,
      [{ stopId: "200535", name: "Victory Blvd / Mountainview Av", lat: 40.615, lon: -74.135 }],
      "to_city",
      { "200535": ["SIM3C"] },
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

await page.route("**/api/stops/monitoring?*", (r) =>
      r.fulfill({
        json: {
          "200535": {
            stopCode: "200535",
            responseTimestamp: new Date().toISOString(),
            fetchedAt: new Date().toISOString(),
            arrivals: [],
            alerts: [],
          },
        },
      }),
    );

    await page.goto("/");
    const bar = page.getByTestId("map-filter-bar");
    await expect(bar).toBeVisible({ timeout: 20_000 });
    const lit = bar.locator('[aria-pressed="true"]');
    await expect(lit).toHaveText(["To Staten Island"]);
    await expect(page.getByTestId("travel-direction-filter-note")).toHaveCount(0);

    await bar.getByRole("button", { name: "Both", exact: true }).click();
    await expect(lit).toHaveText(["Both"]);
    expect(await page.evaluate(() => localStorage.getItem("statentransit.travelDirectionFilter"))).toBe(
      "all",
    );
  });
});