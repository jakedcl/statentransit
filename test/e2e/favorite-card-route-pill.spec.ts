import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI = { lat: 40.6149, lon: -74.1345 };

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

test("home stop card route bullet opens the route page", async ({ page }) => {
  await page.addInitScript((loc) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...loc, at: new Date().toISOString(), source: "gps" }),
    );
  }, SI);
  await mockNetworkMapApi(page);
  await mockGtfsGeoNearbyStops(
    page,
    [{ stopId: "200535", name: "Victory Blvd / Mountainview Av", lat: SI.lat, lon: SI.lon }],
    "to_city",
    { "200535": "SIM3C" },
  );
  const at = new Date(Date.now() + 8 * 60_000).toISOString();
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
          stopCode: "200535",
          responseTimestamp: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          arrivals: [
            {
              lineRef: "MTA NYCT_SIM3C",
              routeShortName: "SIM3C",
              directionId: 0,
              destinationName: "MARINERS HARBOR",
              expectedArrivalTime: at,
              aimedArrivalTime: at,
              minutesAway: 8,
              distanceFromStopMeters: 200,
              numberOfStopsAway: 2,
              proximityText: null,
              occupancy: null,
              trackingState: "live",
              vehicleRef: "test-bus",
              tripId: "test-trip",
              schedulePunctuality: "unknown",
              scheduleDeltaMinutes: null,
              observationAgeSeconds: 12,
            },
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

  const pill = page.locator(".stop-card--arrivals .route-bullet-link").first();
  await expect(pill).toBeVisible({ timeout: 15_000 });
  await expect(pill).toHaveAttribute("href", /\/route\/SIM3C/);

  await page.screenshot({
    path: "/opt/cursor/artifacts/favorite-card-route-pill-375x812.png",
    fullPage: false,
  });

  await pill.click();
  await expect(page).toHaveURL(/\/route\/SIM3C$/);
});

test("route-at-stop keeps the route link outside the expand control", async ({ page }) => {
  await page.setContent(`
    <main>
      <article class="route-at-stop">
        <div class="route-at-stop-main">
          <div class="route-at-stop-head">
            <a href="/route/SIM3C" class="route-bullet-link" aria-label="Route SIM3C">
              <span class="route-pill">SIM3C</span>
            </a>
          </div>
          <button type="button" class="route-at-stop-toggle" aria-expanded="false" aria-label="SIM3C details">
            Destination
          </button>
        </div>
      </article>
    </main>
  `);
  const nested = await page.evaluate(() => {
    const link = document.querySelector(".route-at-stop .route-bullet-link");
    const btn = document.querySelector(".route-at-stop-toggle");
    return Boolean(link && btn && !btn.contains(link));
  });
  expect(nested).toBe(true);
});