import { expect, test } from "@playwright/test";
import {
  mockGtfsGeoNearbyStops,
  mockNetworkMapApi,
  routeArrivalsPollBatch,
} from "./helpers/mock-network-map-api";

const STOP = {
  stopId: "200535",
  name: "Victory Blvd / Stop",
  lat: 40.6087,
  lon: -74.153,
};

async function openHome(page: import("@playwright/test").Page) {
  await page.setViewportSize({ width: 390, height: 844 });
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
  await mockGtfsGeoNearbyStops(page, [STOP], "to_city", { "200535": "SIM3C" });
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false, scheduleReliable: true } }),
  );
  await page.route("**/api/alerts*", (route) =>
    route.fulfill({ json: { alerts: [], failed: [] } }),
  );
}

test("MTA arrivals outage shows the schedule and the feed notice", async ({ page }) => {
  await openHome(page);
  await routeArrivalsPollBatch(page, () => ({
    "200535": {
      stopCode: "200535",
      live: "unavailable",
      arrivals: [
          {
            routeShortName: "SIM3C",
            directionId: 0,
            destinationName: "MIDTOWN",
            minutesAway: 8,
            trackingState: "scheduled",
            tripId: "sched-1",
            aimedArrivalTime: new Date(Date.now() + 8 * 60_000).toISOString(),
          },
      ],
      alerts: [],
    },
  }));
  await page.goto("/");
  await expect(page.getByText("Live MTA bus times are down. Showing the schedule.")).toBeVisible();
  await expect(page.locator(".arrival-row")).toHaveCount(1);
  await expect(page.locator(".stop-card--arrivals")).not.toContainText("Live");
});

test("MTA positions outage leaves arrival times in place", async ({ page }) => {
  await openHome(page);
  await routeArrivalsPollBatch(
    page,
    () => ({
      "200535": {
        arrivals: [
          {
            routeShortName: "SIM3C",
            directionId: 0,
            destinationName: "MIDTOWN",
            vehicleRef: "test-1",
            minutesAway: 6,
            trackingState: "live",
          },
        ],
        alerts: [],
      },
    }),
    { liveBoardExtra: () => ({ feedStatus: "operator_failed", vehicles: [] }) },
  );
  await page.goto("/");
  await expect(
    page.getByText("Live bus locations are down. Arrival times still work."),
  ).toBeVisible();
  await expect(page.locator(".arrival-row")).toHaveCount(1);
});

test("NYC Ferry live outage shows the schedule notice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.showNycFerry", "1");
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.646072,
        lon: -74.074231,
        at: new Date().toISOString(),
      }),
    );
  });
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false, scheduleReliable: true } }),
  );
  await page.route("**/api/alerts*", (route) =>
    route.fulfill({ json: { alerts: [], failed: [] } }),
  );
  await routeArrivalsPollBatch(page, () => ({
    "202140": { arrivals: [], alerts: [] },
  }));
  await page.route("**/api/schedule/departures*", (route) => {
    const stopId = new URL(route.request().url()).searchParams.get("stopId") ?? "";
    return route.fulfill({
      json: {
        agencyId: stopId.startsWith("nycf:") ? "nyc-ferry" : "nyc-dot-siferry",
        stopId,
        realtime: stopId.startsWith("nycf:") ? "unavailable" : "skipped",
        departures: [
          {
            tripId: "t1",
            stopId,
            destinationStopId: "nycf:87",
            departureTime: new Date(Date.now() + 12 * 60_000).toISOString(),
            arrivalTime: new Date(Date.now() + 32 * 60_000).toISOString(),
            serviceId: "weekday",
            serviceDate: "2026-12-31",
            status: "scheduled",
          },
        ],
      },
    });
  });
  await page.goto("/");
  await expect(
    page.getByText("Live NYC Ferry times are down. Showing the schedule."),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
});

test("alerts outage names the agencies that failed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        vehicles: [],
        fetchedAt: new Date().toISOString(),
        feedStatus: "ok",
      },
    }),
  );
  await page.route("**/api/alerts*", (route) =>
    route.fulfill({
      json: { alerts: [], failed: ["mta-nyct-sim", "nyc-ferry"] },
    }),
  );
  await page.route("**/api/routes/SIM3C/layout", (route) =>
    route.fulfill({
      json: {
        route: "SIM3C",
        directions: [
          {
            directionId: 0,
            directionLabel: "To Manhattan",
            stops: [{ stopId: "200535", name: "Victory Blvd", lat: 40.6, lon: -74.1 }],
          },
        ],
      },
    }),
  );
  await page.route("**/api/routes/SIM3C/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], fetchedAt: new Date().toISOString() } }),
  );
  await page.goto("/route/SIM3C");
  await expect(
    page.getByText("Couldn't load service alerts from SIM and NYC Ferry."),
  ).toBeVisible();
});
