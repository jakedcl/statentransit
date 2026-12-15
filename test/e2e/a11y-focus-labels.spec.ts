import { expect, test } from "@playwright/test";
import { mockGtfsGeoApi, mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.describe("labels and keyboard order", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("home sheet content is reached before map locate after skip link", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Plan a trip, choose destination" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeVisible();

    const sheetBeforeMapControls = await page.evaluate(() => {
      const sheet = document.querySelector(".sheet");
      const controls = document.querySelector(".map-controls");
      if (!sheet || !controls) return false;
      return Boolean(sheet.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(sheetBeforeMapControls).toBe(true);
  });

  test("route refresh and direction group use descriptive names", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.route("**/api/routes/SIM33C/layout", (route) =>
      route.fulfill({
        json: {
          routeId: "SIM33C",
          directions: [
            {
              directionId: 0,
              directionLabel: "To Manhattan",
              stops: [{ stopId: "1", name: "HYLAN BLVD/BAY ST" }],
            },
            {
              directionId: 1,
              directionLabel: "To Staten Island",
              stops: [{ stopId: "2", name: "HYLAN BLVD/BAY ST" }],
            },
          ],
        },
      }),
    );
    await page.route("**/api/routes/SIM33C/vehicles", (route) =>
      route.fulfill({ json: { vehicles: [], alerts: [] } }),
    );
    await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
    await page.goto("/route/SIM33C");
    await expect(page.getByRole("button", { name: "Refresh route" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Route direction" })).toBeVisible();
  });

  test("stop page titles the region once and route rows name their control", async ({ page }) => {
    await mockNetworkMapApi(page);
    await mockGtfsGeoApi(page);
    await page.route("**/api/stops/200535", (route) =>
      route.fulfill({
        json: {
          id: "200535",
          code: "200535",
          name: "VICTORY BLVD/WILLOWBROOK PARK",
          lat: 40.6087,
          lon: -74.153,
          direction: null,
          routes: [],
        },
      }),
    );
    await page.route("**/api/stops/200535/monitoring", (route) =>
      route.fulfill({
        json: {
          stopCode: "200535",
          responseTimestamp: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          arrivals: [
            {
              lineRef: "MTA NYCT_SIM3C",
              routeShortName: "SIM3C",
              directionId: 0,
              destinationName: "MARINERS HARBOR",
              expectedArrivalTime: "2026-12-02T12:08:00.000Z",
              aimedArrivalTime: "2026-12-02T12:08:00.000Z",
              minutesAway: 8,
              distanceFromStopMeters: null,
              numberOfStopsAway: 2,
              proximityText: null,
              occupancy: null,
              trackingState: "live",
              vehicleRecordedAtTime: "2026-12-02T12:00:00.000Z",
              vehicleRef: "test-bus",
              schedulePunctuality: "unknown",
              scheduleDeltaMinutes: null,
              observationAgeSeconds: 12,
            },
          ],
          alerts: [],
        },
      }),
    );
    await page.route("**/api/routes/status*", (route) =>
      route.fulfill({ json: { routes: [] } }),
    );
    await page.goto("/stop/200535");
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(/Willowbrook/i);
    const section = page.locator("section.stop-view");
    await expect(section).toHaveAttribute("aria-labelledby", "stop-view-title");
    await expect(section).not.toHaveAttribute("aria-label");
    await expect(page.getByRole("region", { name: "SIM3C arrivals" })).toBeVisible();
  });

  test("layers travel direction group and plan result name", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Map layers", exact: true }).click();
    await expect(page.getByRole("group", { name: "Travel direction" })).toBeVisible();

    await page.context().setGeolocation({ latitude: 40.741, longitude: -73.9897 });
    await page.context().grantPermissions(["geolocation"]);
    await page.route("**/api/routes/nearby?*", (route) =>
      route.fulfill({ json: { placeLabel: "Flatiron", results: [] } }),
    );
    await page.route("**/api/geocode/stops?*", (route) =>
      route.fulfill({ json: { results: [] } }),
    );
    await page.goto("/plan");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue(/flatiron/i, {
      timeout: 15_000,
    });
    await page.route("**/api/trip/plan?*", (route) =>
      route.fulfill({
        json: {
          options: [
            {
              routeShortName: "SIM33C",
              directionId: 0,
              patternId: "t",
              boardStopId: "1",
              boardStopName: "E 23 ST/BROADWAY",
              alightStopId: "2",
              alightStopName: "VICTORY BLVD/WILLOWBROOK PARK",
              boardLat: 40.74,
              boardLon: -73.99,
              alightLat: 40.6,
              alightLon: -74.15,
              walkToMinutes: 4,
              rideMinutesEstimate: 50,
              walkFromMinutes: 8,
              waitMinutes: 4,
              totalMinutesEstimate: 68,
              nextArrivals: [],
              pathCoords: [],
              pathStopIds: [],
            },
          ],
        },
      }),
    );
    await page.getByLabel("To", { exact: true }).fill("College");
    await page.route("**/api/geocode?*", (route) =>
      route.fulfill({
        json: {
          results: [{ label: "College of Staten Island", lat: 40.6, lon: -74.15 }],
        },
      }),
    );
    await page.getByRole("option", { name: /college of staten island/i }).click();
    const card = page.locator(".plan-result").first();
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(card).toHaveAccessibleName(/SIM33C|E 23 St|Willowbrook|board here/i);
  });
});