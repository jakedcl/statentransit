import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops } from "./helpers/mock-network-map-api";

test("offline polling keeps the last arrivals on Nearby cards", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.resetGeoCache", "1");
    localStorage.setItem("statentransit.userLocation", JSON.stringify({
      lat: 40.6087, lon: -74.153, at: new Date().toISOString(),
    }));
  });
  let batchCalls = 0;
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  await mockGtfsGeoNearbyStops(
    page,
    [{ stopId: "200535", name: "Victory Blvd / Stop", lat: 40.6087, lon: -74.153 }],
    "to_city",
    { "200535": "SIM3C" },
  );
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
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

await page.route("**/api/stops/monitoring?*", (route) => {
    batchCalls += 1;
    return route.fulfill({
      json: {
        "200535": {
          stopCode: "200535",
          arrivals: [{
            routeShortName: "SIM3C",
            directionId: 0,
            destinationName: "Manhattan",
            minutesAway: 6,
            trackingState: "live",
            vehicleRef: "v1",
          }],
          alerts: [],
        },
      },
    });
  });

  await page.goto("/");
  await expect(page.locator(".arrival-row")).toHaveCount(1);
  const callsBeforeOffline = batchCalls;

  await context.setOffline(true);
  await expect(page.locator(".ui-banner")).toContainText("Offline · times from");
  await expect(page.locator(".arrival-row")).toHaveCount(1);
  await expect(page.getByText("Arrivals didn’t load.")).toHaveCount(0);

  await page.getByRole("button", { name: "Refresh arrivals" }).click();
  await expect(page.locator(".arrival-row")).toHaveCount(1);
  await expect(page.getByText("Arrivals didn’t load.")).toHaveCount(0);
  expect(batchCalls).toBe(callsBeforeOffline);
});