import { expect, test } from "@playwright/test";
import { mockGtfsGeoApi } from "./helpers/mock-network-map-api";

test("Arrivals fetches one monitoring batch and preserves cards after a partial failure", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.userLocation", JSON.stringify({
      lat: 40.6087, lon: -74.153, at: new Date().toISOString(),
    }));
  });
  const stopIds = Array.from({ length: 10 }, (_, i) => String(200535 + i));
  await page.route("**/api/stops/nearby*", (route) => route.fulfill({
    json: {
      commute: "to_city",
      stops: stopIds.map((stopId, i) => ({
        stopId, name: "Victory Blvd / Stop " + i, lat: 40.6087, lon: -74.153 + i * 0.0001,
        walkMinutes: i + 1, distanceMeters: 50 + i * 15, directionLabel: "To Manhattan",
      })),
    },
  }));

  let batches = 0;
  let singles = 0;
  await page.route("**/api/stops/*/monitoring", (route) => {
    singles++;
    return route.fulfill({ json: { arrivals: [], alerts: [] } });
  });
  await page.route("**/api/stops/monitoring?*", (route) => {
    batches++;
    const ids = new URL(route.request().url()).searchParams.get("ids")?.split(",");
    expect(ids).toEqual(stopIds);
    return route.fulfill({
      json: Object.fromEntries(stopIds.map((id, i) => [
        id,
        i === 1 && batches === 1 ? null : {
          arrivals: [{
            routeShortName: "SIM3C", destinationName: "MIDTOWN",
            vehicleRef: "test-" + i, minutesAway: 6,
          }],
          alerts: [],
        },
      ])),
    });
  });
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
  await mockGtfsGeoApi(page);

  await page.goto("/");
  await expect(page.locator(".stop-card--arrivals")).toHaveCount(10);
  await expect(page.locator(".arrival-row")).toHaveCount(9);
  await expect(page.getByText("Couldn’t load arrivals. Try again shortly.")).toHaveCount(1);
  expect(batches).toBe(1);
  expect(singles).toBe(0);

  await page.getByRole("button", { name: "Refresh arrivals" }).nth(1).click();
  await expect(page.locator(".arrival-row")).toHaveCount(10);
  expect(batches).toBe(2);
  expect(singles).toBe(0);
});
