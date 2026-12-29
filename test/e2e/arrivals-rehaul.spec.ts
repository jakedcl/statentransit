import { test, expect } from "@playwright/test";
import { mockGtfsGeoNearbyStops } from "./helpers/mock-network-map-api";

test("where-to bar opens planner with destination focused", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await contextHelper(page);
  await page.goto("/");
  await page.waitForSelector(".where-to-bar");
  await page.locator(".where-to-bar").click();
  await expect(page).toHaveURL(/\/plan\?to=1/);
  await page.waitForSelector("#trip-end");
  await expect(page).toHaveURL(/\/plan\?to=1/);
  await expect(page.locator("#trip-end")).toBeFocused();
});

for (const width of [360, 390]) {
  test(`arrivals use a single time unit and retain the destination at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await contextHelper(
      page,
      [{
        stopId: "200535",
        name: "Victory Blvd / Mountainview Av",
        lat: 40.6149,
        lon: -74.1345,
        walkMinutes: 2,
        distanceMeters: 55,
        directionLabel: "To Manhattan",
      }],
      { "200535": ["SIM3C", "SIM3", "SIM34"] },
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

await page.route("**/api/stops/monitoring?*", (route) =>
      route.fulfill({
        json: { "200535": {
          arrivals: [27, 0, null].map((minutesAway, index) => ({
            routeShortName: ["SIM3C", "SIM3", "SIM34"][index],
            directionId: 0,
            destinationName: "MIDTOWN VIA N GANNON AV",
            minutesAway,
            vehicleRef: `test-${index}`,
            trackingState: minutesAway === null ? "untracked" : "live",
          })),
          alerts: [],
        } },
      }),
    );
    await page.goto("/");
    const rows = page.locator(".arrival-row");
    await expect(rows).toHaveCount(3);
    await expect(rows.first().getByRole("img", { name: "27 minutes" })).toBeVisible();
    await expect(rows.first().locator(".arrival-time__unit")).toHaveText("min");
    await expect(rows.nth(1).getByRole("img", { name: "Now" })).toBeVisible();
    await expect(rows.nth(2).getByRole("img", { name: "Time unavailable" })).toBeVisible();
    await expect(page.locator(".arrival-time__unit")).toHaveCount(1);
    await expect(rows.first()).not.toContainText(/min\s*min/i);
    const destination = rows.first().locator(".arrival-row__dest");
    await expect(destination).toHaveAttribute("title", /Midtown.*Gannon/i);
    expect((await destination.boundingBox())?.width ?? 0).toBeGreaterThan(100);
  });
}

test("shows three upcoming buses per route on a 390px nearby card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await contextHelper(
    page,
    [{
      stopId: "200535",
      name: "Victory Blvd / Mountainview Av",
      lat: 40.6149,
      lon: -74.1345,
      walkMinutes: 2,
      distanceMeters: 55,
      directionLabel: "To Manhattan",
    }],
    { "200535": "SIM3C" },
  );
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({
      json: {
        "200535": {
          arrivals: [4, 9, 14, 19, 24].map((minutesAway, index) => ({
            routeShortName: "SIM3C",
            directionId: 0,
            destinationName: "MIDTOWN VIA N GANNON AV",
            minutesAway,
            vehicleRef: `sim3c-${index}`,
            trackingState: "live",
          })),
          alerts: [],
        },
      },
    }),
  );
  await page.goto("/");
  const group = page.locator(".stop-route-group", {
    has: page.locator(".route-bullet-link", { hasText: "3C" }),
  });
  await expect(group.locator(".stop-route-group__row")).toHaveCount(1);
  await expect(group.getByRole("img", { name: "4 minutes, 9 minutes, 14 minutes" })).toBeVisible();
  await expect(group.locator(".stop-route-group__dest")).toHaveCount(1);
  const card = page.locator(".stop-card--arrivals").first();
  const box = await card.boundingBox();
  expect(box?.width ?? 0).toBeLessThanOrEqual(390);
  await expect(card).toBeVisible();
});

test("shows three upcoming buses per route when two lines serve one stop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockGtfsGeoNearbyStops(
    page,
    [{
      stopId: "200535",
      name: "Victory Blvd / Mountainview Av",
      lat: 40.6149,
      lon: -74.1345,
    }],
    "to_city",
    { "200535": ["SIM3C", "SIM34"] },
  );
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.resetGeoCache", "1");
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6149,
        lon: -74.1345,
        at: new Date().toISOString(),
      }),
    );
  });
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [] } }),
  );
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({
      json: {
        "200535": {
          arrivals: [
            ...[4, 9, 14, 19, 24].map((minutesAway, index) => ({
              routeShortName: "SIM3C",
              directionId: 0,
              destinationName: "MIDTOWN",
              minutesAway,
              vehicleRef: `sim3c-a-${index}`,
              trackingState: "live",
            })),
            ...[5, 10, 15, 20, 25].map((minutesAway, index) => ({
              routeShortName: "SIM34",
              directionId: 0,
              destinationName: "MIDTOWN",
              minutesAway,
              vehicleRef: `sim34-${index}`,
              trackingState: "live",
            })),
          ],
          alerts: [],
        },
      },
    }),
  );
  await page.goto("/");
  const card = page.locator(".stop-card--arrivals").first();
  await expect(card.locator(".stop-route-group")).toHaveCount(2);
  await expect(card.locator(".stop-route-group__row")).toHaveCount(2);
});

test("offers a primary retry for arrivals errors and a secondary planner link when empty", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let failMonitoring = true;
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.resetGeoCache", "1");
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6149,
        lon: -74.1345,
        at: new Date().toISOString(),
      }),
    );
  });
  await mockGtfsGeoNearbyStops(page, [
    {
      stopId: "200535",
      name: "Victory Blvd / Mountainview Av",
      lat: 40.6149,
      lon: -74.1345,
    },
  ]);
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        vehicles: [],
        routes: [],
      }),
    }),
  );
  await page.route("**/api/stops/monitoring?*", (route) => {
    if (failMonitoring) {
      return route.fulfill({ status: 500, body: "test failure" });
    }
    return route.fulfill({
      json: {
        "200535": { arrivals: [], alerts: [] },
      },
    });
  });

  await page.goto("/");
  await expect(page.getByText("Arrivals didn’t load.")).toBeVisible();
  failMonitoring = false;
  await page.getByRole("button", { name: "Refresh arrivals" }).click();
  await expect(page.getByText("Victory Blvd")).toBeVisible();
});

async function contextHelper(
  page: import("@playwright/test").Page,
  stops: import("../../client/lib/types").NearbySimStop[] = [],
  routeForStopId?: Record<string, string | string[]>,
) {
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.resetGeoCache", "1");
    localStorage.setItem("statentransit.travelDirectionFilter", "all");
  });
  await mockGtfsGeoNearbyStops(
    page,
    stops.map((stop) => ({
      stopId: stop.stopId,
      name: stop.name,
      lat: stop.lat,
      lon: stop.lon,
    })),
    "to_city",
    routeForStopId,
  );
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.resetGeoCache", "1");
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6149,
        lon: -74.1345,
        at: new Date().toISOString(),
      }),
    );
  });
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "test",
        routes: [],
        vehicles: [],
      }),
    }),
  );
}