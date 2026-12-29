import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops } from "./helpers/mock-network-map-api";

// Mocked MTA payloads: this checks offline copy and reconnect behavior, not live data.
test("offline Arrivals shows the last successful load time and refreshes on reconnect", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
    [
      {
        stopId: "200535",
        name: "Victory Blvd / Stop",
        lat: 40.6087,
        lon: -74.153,
      },
    ],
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
            aimedArrivalTime: new Date(Date.now() + 6 * 60_000).toISOString(),
            expectedArrivalTime: null,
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
  await expect(page.locator(".arrival-row__asof")).toHaveCount(0);
  await expect(page.locator(".ui-banner")).toHaveCount(0);

  await context.setOffline(true);
  const banner = page.locator(".ui-banner");
  await expect(banner).toHaveText(/^Offline · times from \d{1,2}:\d{2} [AP]M$/);
  const time = (await banner.innerText()).replace("Offline · times from ", "");
  await expect(page.locator(".arrival-row__asof")).toHaveText(`As of ${time}`);

  const before = batchCalls;
  await context.setOffline(false);
  await expect(banner).toHaveCount(0);
  await expect(page.locator(".arrival-row__asof")).toHaveCount(0);
  await expect.poll(() => batchCalls).toBeGreaterThan(before);
});
