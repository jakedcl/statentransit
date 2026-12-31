import { test, expect } from "@playwright/test";
import { mockGtfsGeoNearbyStops } from "./helpers/mock-network-map-api";
import { mockPlanner } from "./helpers/mock-planner";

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
            label: "W 42 ST / 8 AV, Manhattan, NY, USA",
            lat: 40.757575,
            lon: -73.990464,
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
        placeLabel: "Eltingville Transit Center",
        userOnStatenIsland: true,
      }),
    });
  });
  await mockPlanner(page);
  await page.clock.setFixedTime(new Date("2027-01-05T11:55:00.000Z"));

  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.560594,
        lon: -74.171242,
        at: new Date().toISOString(),
      }),
    );
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await mockGtfsGeoNearbyStops(page, []);
  await page.goto("/");
  await page.locator("#where-to").click();
  await expect(page).toHaveURL(/\/plan\?to=1/);
  await page.locator("#trip-end").fill("midtown");
  await expect(page.locator(".plan-suggestions")).toBeVisible({
    timeout: 5000,
  });
  await expect(
    page.getByRole("option", { name: /W 42 St/i }),
  ).toBeVisible();
  await page.getByRole("option", { name: /W 42 St/i }).click();
  await expect(
    page.locator(`article.plan-result:has([data-route="SIM4"])`),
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
  await mockPlanner(page);
  await page.clock.setFixedTime(new Date("2027-01-05T16:00:00.000Z"));
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.560594,
        lon: -74.171242,
        at: new Date().toISOString(),
      }),
    );
  });
  await page.route(/\/api\/geocode\?/, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            label: "W 42 ST / 8 AV, Manhattan, NY, USA",
            lat: 40.757575,
            lon: -73.990464,
            source: "geosearch",
          },
        ],
      }),
    });
  });
  await page.goto("/plan");
  await page.locator("#trip-end").fill("midtown");
  await page.getByRole("option", { name: /W 42 St/i }).click();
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
  await mockPlanner(page);
  await page.goto("/plan");
  await expect(page.getByText(/offline/i)).toBeVisible();
});