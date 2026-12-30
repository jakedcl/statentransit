import { test, expect } from "@playwright/test";
import { mockGtfsGeoNearbyStops } from "./helpers/mock-network-map-api";

test("where-to from arrivals opens planner and plans on first suggestion", async ({
  page,
}) => {
  await page.route(/\/api\/geocode\/stops/, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            stopId: "404942",
            name: "E 23 ST / BROADWAY",
            lat: 40.74,
            lon: -73.99,
            routes: ["SIM3C", "SIM3"],
          },
        ],
      }),
    });
  });
  await page.route(/\/api\/geocode\?/, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            label: "33 SAWYER AVENUE, Staten Island, NY, USA",
            lat: 40.63367,
            lon: -74.1156,
            source: "geosearch",
          },
        ],
      }),
    });
  });
  await page.route("**/api/routes/nearby*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        direction: "to_city",
        asOf: new Date().toISOString(),
        results: [],
        placeLabel: "Saint George, Staten Island",
        userOnStatenIsland: true,
      }),
    });
  });
  await page.route("**/api/trip/plan?*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        options: [
          {
            routeShortName: "SIM3",
            walkToMinutes: 8,
            walkFromMinutes: 10,
            stopCount: 14,
            boardStopName: "5 AV/W 40 ST",
            alightStopName: "VICTORY BLVD/WESTCOTT BLVD",
            waitMinutes: 5,
            rideMinutesEstimate: 30,
            totalMinutesEstimate: 53,
            nextArrivals: [{ routeShortName: "SIM3", minutesAway: 5, destinationName: "MIDTOWN via 6 AV" }],
            pathCoords: [],
            pathStopIds: [],
            directionId: 1,
            patternId: "x",
            boardStopId: "1",
            alightStopId: "2",
            boardLat: 40.75,
            boardLon: -73.98,
            alightLat: 40.62,
            alightLon: -74.12,
          },
        ],
        limits: { destWalkMaxMiles: 0.4, monitoredBoardStops: 5 },
      }),
    });
  });

  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.643,
        lon: -74.074,
        at: new Date().toISOString(),
      }),
    );
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await mockGtfsGeoNearbyStops(page, []);
  await page.goto("/");
  await page.locator("#where-to").click();
  await expect(page).toHaveURL(/\/plan\?to=1/);
  await page.locator("#trip-end").fill("33 sawyer");
  await expect(page.locator(".plan-suggestions")).toBeVisible({
    timeout: 5000,
  });
  await expect(
    page.getByRole("option", { name: /33 Sawyer Avenue/i }),
  ).toBeVisible();
  await page.getByRole("option", { name: /33 Sawyer Avenue/i }).click();
  await expect(
    page.locator(`[role='listitem']:has([data-route="SIM3"])`),
  ).toBeVisible({
    timeout: 5000,
  });
});

test("trip planner shows title-case flat suggestions", async ({ page }) => {
  await page.route(/\/api\/geocode\/stops/, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            stopId: "404942",
            name: "E 23 ST / BROADWAY",
            lat: 40.74,
            lon: -73.99,
            routes: ["SIM3C"],
          },
        ],
      }),
    });
  });
  await page.route(/\/api\/geocode\?/, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            label: "33 SAWYER AVENUE, Staten Island, NY, USA",
            lat: 40.63367,
            lon: -74.1156,
            source: "geosearch",
          },
        ],
      }),
    });
  });
  await page.route("**/api/routes/nearby*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        direction: "to_city",
        asOf: new Date().toISOString(),
        results: [],
        placeLabel: "Saint George, Staten Island",
        userOnStatenIsland: true,
      }),
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/plan");
  await page.locator("#trip-end").click();
  await page.locator("#trip-end").fill("33 sawyer");
  await expect(page.locator(".plan-suggestions")).toBeVisible({
    timeout: 5000,
  });
  await expect(
    page.getByRole("option", { name: /33 Sawyer Avenue/i }),
  ).toBeVisible();
  await expect(page.getByRole("option", { name: /E 23 St/i })).toBeVisible();
});

test("trip planner start shows short place label from geolocation", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Geolocation mock is chromium-focused",
  );
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({
    latitude: 40.643,
    longitude: -74.074,
  });
  await page.route("**/api/routes/nearby*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        direction: "to_city",
        asOf: new Date().toISOString(),
        results: [],
        placeLabel: "Saint George, Staten Island",
        userOnStatenIsland: true,
      }),
    });
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/plan");
  await expect(page.locator("#trip-start")).toHaveValue("St George", {
    timeout: 8000,
  });
  await expect(
    page.getByRole("button", { name: "Use my current location" }),
  ).toBeVisible();
});

test("no route shows state block", async ({ page }) => {
  await page.route("**/api/routes/nearby*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        direction: "to_city",
        asOf: new Date().toISOString(),
        results: [],
        placeLabel: "Saint George, Staten Island",
        userOnStatenIsland: true,
      }),
    });
  });
  await page.route(/\/api\/geocode\?/, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            label: "1 LIBERTY ST, Manhattan, NY, USA",
            lat: 40.709,
            lon: -74.011,
            source: "geosearch",
          },
        ],
      }),
    });
  });
  await page.route("**/api/trip/plan?*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        options: [],
        noGoodRoute: true,
        scheduleReliable: true,
        reason: "not_running",
        nextServiceAt: new Date(Date.now() + 2 * 24 * 3600_000).toISOString(),
        message: "No good direct SIM route to this destination",
        limits: { monitoredBoardStops: 5 },
      }),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.643,
        lon: -74.074,
        at: new Date().toISOString(),
      }),
    );
  });
  await page.goto("/plan");
  await page.locator("#trip-end").fill("liberty");
  await page.getByRole("option", { name: /Liberty St/i }).click();
  await expect(page.locator(".state-block__msg")).toContainText(
    /No direct SIM for this trip/i,
    { timeout: 8000 },
  );
  await expect(page.locator(".state-block__detail")).toContainText(
    /running on this trip right now/i,
  );
  await expect(page.locator(".state-block__detail")).toContainText(
    /Next service [A-Z][a-z]{2} \d{1,2}:\d{2} [AP]M/,
  );
});

test("offline banner on plan page", async ({ page }) => {
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false, scheduleReliable: true } }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "onLine", {
      get: () => false,
      configurable: true,
    });
    window.dispatchEvent(new Event("offline"));
  });
  await page.route("**/api/routes/nearby*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        direction: "to_city",
        asOf: new Date().toISOString(),
        results: [],
        placeLabel: "Saint George, Staten Island",
        userOnStatenIsland: true,
      }),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.643,
        lon: -74.074,
        at: new Date().toISOString(),
      }),
    );
  });
  await page.route("**/api/geocode*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/trip/plan*", (route) =>
    route.fulfill({
      json: { asOf: new Date().toISOString(), options: [] },
    }),
  );
  await page.goto("/plan");
  await expect(page.getByText(/offline/i)).toBeVisible();
});