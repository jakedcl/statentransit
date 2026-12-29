import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, routeArrivalsPollBatch } from "./helpers/mock-network-map-api";

test("Arrivals fetches one monitoring batch and preserves cards after a partial failure", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.resetGeoCache", "1");
    localStorage.setItem("statentransit.userLocation", JSON.stringify({
      lat: 40.6087, lon: -74.153, at: new Date().toISOString(),
    }));
  });
  const stopIds = Array.from({ length: 10 }, (_, i) => String(200535 + i));
  const mockRoutes = [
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
  ] as const;
  await mockGtfsGeoNearbyStops(
    page,
    stopIds.map((stopId, i) => ({
      stopId,
      name: `Victory Blvd / Stop ${i}`,
      lat: 40.6087,
      lon: -74.153 + i * 0.0001,
    })),
    "to_city",
    Object.fromEntries(
      stopIds.map((id, i) => [id, mockRoutes[i] ?? "SIM3C"]),
    ),
  );

  let pollCalls = 0;
  let singles = 0;
  await page.route("**/api/stops/*/monitoring", (route) => {
    singles++;
    return route.fulfill({ json: { arrivals: [], alerts: [] } });
  });
  await routeArrivalsPollBatch(page, (ids) => {
    expect(ids).toEqual(stopIds);
    pollCalls += 1;
    const firstPoll = pollCalls === 1;
    return Object.fromEntries(
      stopIds.map((id, i) => [
        id,
        i === 1 && firstPoll
          ? null
          : {
              arrivals: [
                {
                  routeShortName: mockRoutes[i] ?? "SIM3C",
                  directionId: 0,
                  destinationName: "MIDTOWN",
                  vehicleRef: "test-" + i,
                  minutesAway: 6,
                  trackingState: "live",
                },
              ],
              alerts: [],
            },
      ]),
    );
  });
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));

  await page.goto("/");
  await expect(page.locator(".stop-card--arrivals")).toHaveCount(10);
  await expect(page.locator(".arrival-row")).toHaveCount(9);
  await expect(page.getByText("Arrivals didn’t load.")).toHaveCount(1);
  expect(pollCalls).toBe(1);
  expect(singles).toBe(0);

  await page.getByRole("button", { name: "Refresh arrivals" }).click();
  await expect(page.locator(".arrival-row")).toHaveCount(10);
  expect(pollCalls).toBe(2);
  expect(singles).toBe(0);
});
