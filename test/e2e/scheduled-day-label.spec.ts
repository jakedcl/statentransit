import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI = { lat: 40.6149, lon: -74.1345 };

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

test("scheduled times that are not today say which day", async ({ page }) => {
  await page.addInitScript((loc) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...loc, at: new Date().toISOString(), source: "gps" }),
    );
  }, SI);
  await mockNetworkMapApi(page);
  await mockGtfsGeoNearbyStops(page, [
    { stopId: "200535", name: "VICTORY BLVD/MOUNTAINVIEW AV", lat: SI.lat, lon: SI.lon },
  ]);
  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
  const arrival = (id: string, hours: number) => ({
    routeShortName: "SIM3C",
    destinationName: "MIDTOWN VIA N GANNON AV",
    minutesAway: Math.round(hours * 60),
    vehicleRef: id,
    trackingState: "scheduled",
    aimedArrivalTime: inHours(hours),
    expectedArrivalTime: null,
  });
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
      json: {
        "200535": {
          arrivals: [
            {
              routeShortName: "SIM3C",
              destinationName: "MIDTOWN VIA N GANNON AV",
              minutesAway: 0,
              vehicleRef: "live-1",
              trackingState: "live",
              aimedArrivalTime: null,
              expectedArrivalTime: inHours(0),
            },
            arrival("a", 24),
            arrival("b", 72),
          ],
          alerts: [],
        },
      },
    }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
  await page.goto("/");

  const scheduled = page.locator(".stop-card--arrivals .arrival-scheduled");
  await expect(scheduled).toBeVisible({ timeout: 15_000 });
  await expect(scheduled).toHaveCount(1);
  const text = (await scheduled.innerText()).replace(/\u00a0/g, " ");
  // Same headsign: tomorrow and the later weekday; may wrap across lines on narrow cards.
  expect(text).toMatch(/^Scheduled[\s\S]*Tomorrow \d{1,2}:\d{2} [AP]M,/);
  expect(text).toMatch(/(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d{1,2}:\d{2} [AP]M/);
  expect(text).not.toMatch(/^Scheduled\s*,/);
  await expect(
    page.locator(".stop-card--arrivals").getByRole("img", { name: "Now" }),
  ).toBeVisible();
});
