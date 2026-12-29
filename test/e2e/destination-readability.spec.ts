import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI = { lat: 40.6149, lon: -74.1345 };
const DEST = "SOHO HOUSTON ST via CHURCH ST";

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

test("scheduled rows show the full destination at 375px", async ({ page }) => {
  await page.addInitScript((loc) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...loc, at: new Date().toISOString(), source: "gps" }),
    );
  }, SI);
  await mockNetworkMapApi(page);
  await mockGtfsGeoNearbyStops(
    page,
    [{ stopId: "200535", name: "VICTORY BLVD/MOUNTAINVIEW AV", lat: SI.lat, lon: SI.lon }],
    "to_city",
    { "200535": "SIM3C" },
  );
  const scheduled = (id: string, hours: number) => ({
    lineRef: "MTA NYCT_SIM3C",
    routeShortName: "SIM3C",
    directionId: 0,
    destinationName: DEST,
    expectedArrivalTime: null,
    aimedArrivalTime: new Date(Date.now() + hours * 3_600_000).toISOString(),
    minutesAway: hours * 60,
    trackingState: "scheduled",
    vehicleRef: id,
    tripId: id,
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
          arrivals: [scheduled("a", 2), scheduled("b", 3), scheduled("c", 4)],
          alerts: [],
        },
      },
    }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
  await page.goto("/");

  const dest = page.locator(".stop-card--arrivals .stop-route-group__dest").first();
  await expect(dest).toBeVisible({ timeout: 15_000 });
  await expect(dest).toHaveText(/Soho Houston St via Church St/i);
  const scheduledText = (
    await page.locator(".stop-card--arrivals .arrival-scheduled").first().innerText()
  ).replace(/\u00a0/g, " ");
  expect(scheduledText).toMatch(/^Scheduled[\s\S]+(AM|PM)/);
  expect(scheduledText).toContain(",");
  expect(scheduledText).not.toMatch(/^Scheduled\s*,/);
  await expect(page.locator(".stop-card--arrivals .stop-route-group__row")).toHaveCount(1);
});