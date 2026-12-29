import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI = { lat: 40.6149, lon: -74.1345 };

test.describe("SIM route pill sizing", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true });

  test("route bullet font stays at or below arrival minutes on mobile", async ({ page }) => {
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
      { "200535": "SIM34" },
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
            arrivals: [
              {
                lineRef: "MTA NYCT_SIM34",
                routeShortName: "SIM34",
                directionId: 0,
                destinationName: "MARINERS HARBOR",
                expectedArrivalTime: at,
                aimedArrivalTime: at,
                minutesAway: 8,
                trackingState: "live",
                vehicleRef: "v1",
                tripId: "t1",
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
    const card = page.locator(".stop-card--arrivals").first();
    await expect(card).toBeVisible({ timeout: 15_000 });

    const sizes = await card.evaluate(() => {
      const minutes = document.querySelector(
        ".arrival-time__number",
      ) as HTMLElement | null;
      const pill = document.querySelector(
        ".route-bullet-link .route-pill__label",
      ) as HTMLElement | null;
      if (!minutes || !pill) return null;
      const minuteFont = parseFloat(getComputedStyle(minutes).fontSize);
      const pillFont = parseFloat(getComputedStyle(pill).fontSize);
      return { minuteFont, pillFont };
    });
    expect(sizes).not.toBeNull();
    expect(sizes!.pillFont).toBeLessThanOrEqual(sizes!.minuteFont);

    await page.screenshot({
      path: test.info().outputPath("inline-arrivals-route-pill-375x812.png"),
      fullPage: false,
    });
  });

  test("omits unknown minutes from inline live lists", async ({ page }) => {
    await page.addInitScript((loc) => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ ...loc, at: new Date().toISOString(), source: "gps" }),
      );
    }, SI);
    await mockNetworkMapApi(page);
    await mockGtfsGeoNearbyStops(
      page,
      [{ stopId: "200535", name: "Broadway / Vesey St", lat: 40.71, lon: -74.01 }],
      "to_city",
      { "200535": "SIM34" },
    );
    await page.route("**/api/stops/monitoring?*", (route) =>
      route.fulfill({
        json: {
          "200535": {
            arrivals: [
              { routeShortName: "SIM34", directionId: 0, destinationName: "MIDTOWN", minutesAway: 3, trackingState: "live", vehicleRef: "a" },
              { routeShortName: "SIM34", directionId: 0, destinationName: "MIDTOWN", minutesAway: null, trackingState: "untracked", vehicleRef: "b" },
              { routeShortName: "SIM34", directionId: 0, destinationName: "MIDTOWN", minutesAway: 58, trackingState: "live", vehicleRef: "c" },
            ],
            alerts: [],
          },
        },
      }),
    );
    await page.goto("/");
    await expect(
      page.getByRole("img", { name: "3 minutes, 58 minutes" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".stop-card--arrivals")).not.toContainText("—");
  });

  test("desktop layout at 1280x800", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockNetworkMapApi(page);
    await mockGtfsGeoNearbyStops(
      page,
      [{ stopId: "200535", name: "Broadway / Vesey St", lat: 40.71, lon: -74.01 }],
      "to_city",
      { "200535": "SIM34" },
    );
    await page.route("**/api/stops/monitoring?*", (route) =>
      route.fulfill({
        json: {
          "200535": {
            arrivals: [8, 24, 33].map((minutesAway, i) => ({
              lineRef: "MTA NYCT_SIM34",
              routeShortName: "SIM34",
              directionId: 0,
              destinationName: "MARINERS HARBOR",
              minutesAway,
              trackingState: "live",
              vehicleRef: `v${i}`,
              tripId: `t${i}`,
            })),
            alerts: [],
          },
        },
      }),
    );
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: 40.71,
          lon: -74.01,
          at: new Date().toISOString(),
        }),
      );
    });
    await page.goto("/");
    await expect(page.getByRole("img", { name: "8 minutes, 24 minutes, 33 minutes" })).toBeVisible({
      timeout: 15_000,
    });
    await page.screenshot({
      path: test.info().outputPath("inline-arrivals-desktop-1280x800.png"),
      fullPage: false,
    });
  });
});