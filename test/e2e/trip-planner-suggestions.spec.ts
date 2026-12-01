import { test, expect } from "@playwright/test";

test("trip planner shows mocked address and stop suggestions", async ({
  page,
}) => {
  await page.route("**/api/geocode/stops*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            stopId: "404942",
            name: "E 23 St / Broadway",
            lat: 40.74,
            lon: -73.99,
            routes: ["SIM3C", "SIM3"],
          },
        ],
      }),
    });
  });
  await page.route("**/api/geocode?*", async (route) => {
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
  await expect(page.locator(".trip-suggestions")).toBeVisible({
    timeout: 5000,
  });
  const mains = page.locator(".trip-suggestion-main");
  const count = await mains.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(mains.nth(i)).not.toHaveText("");
  }
  await expect(page.getByRole("button", { name: /SAWYER AVENUE/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /E 23 St/i })).toBeVisible();
  await expect(page.locator(".trip-suggestion-tag", { hasText: "Address" })).toBeVisible();
});

test("trip planner start shows place label from geolocation", async ({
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
  await expect(page.locator("#trip-start")).toHaveValue(/Saint George/i, {
    timeout: 8000,
  });
  await expect(page.getByRole("button", { name: "Use my location" })).toHaveCount(
    0,
  );
});

test("trip planner accepts Manhattan geolocation as start", async ({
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
    latitude: 40.7396,
    longitude: -73.9897,
  });
  await page.route("**/api/routes/nearby*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        direction: "from_city",
        asOf: new Date().toISOString(),
        results: [],
        placeLabel: "Flatiron District, Manhattan",
        userOnStatenIsland: false,
      }),
    });
  });
  await page.route("**/api/geocode?*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            label: "33 SAWYER AVENUE, Staten Island, NY, USA",
            lat: 40.617394,
            lon: -74.126424,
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
            nextArrivals: [],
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
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/plan");
  await expect(page.locator("#trip-start")).toHaveValue(/Flatiron/i, {
    timeout: 8000,
  });
  await expect(
    page.getByText(/outside Staten Island/i),
  ).toHaveCount(0);
  await page.locator("#trip-end").fill("33 sawyer");
  await page.getByRole("button", { name: /SAWYER AVENUE/i }).click();
  await page.getByRole("button", { name: /Plan trip/i }).click();
  await expect(page.locator(".trip-card")).toContainText("SIM3", {
    timeout: 5000,
  });
});