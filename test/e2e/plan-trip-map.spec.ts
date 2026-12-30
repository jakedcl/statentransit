import { expect, test } from "@playwright/test";
import type { TripPlanOption } from "../../client/lib/types";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { openInApp, pickDirection } from "./helpers/filters";

const start = { latitude: 40.7359, longitude: -73.9905 };
const trip: TripPlanOption = {
  routeShortName: "SIM33C",
  directionId: 0,
  patternId: "test",
  boardStopId: "board",
  boardStopName: "UNION SQ E/14 ST",
  alightStopId: "alight",
  alightStopName: "33 SAWYER AVE",
  boardLat: start.latitude,
  boardLon: start.longitude,
  alightLat: 40.608,
  alightLon: -74.153,
  walkToMinutes: 2,
  rideMinutesEstimate: 40,
  walkFromMinutes: 5,
  waitMinutes: 3,
  waitSource: "live",
  totalMinutesEstimate: 50,
  nextArrivals: [],
  pathStopIds: ["board", "mid", "alight"],
  pathCoords: [
    { lat: start.latitude, lon: start.longitude, name: "Board" },
    { lat: 40.65, lon: -74.02, name: "Mid" },
    { lat: 40.608, lon: -74.153, name: "Alight" },
  ],
};

test("plan greys other routes and only draws approaching buses", async ({ page }) => {
  await mockNetworkMapApi(page);
  await page.context().setGeolocation(start);
  await page.context().grantPermissions(["geolocation"]);
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Union Square", results: [] } }),
  );
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({
      json: { results: [{ label: "33 Sawyer Ave", lat: 40.608, lon: -74.153 }] },
    }),
  );
  await page.route("**/api/trip/plan?*", (route) =>
    route.fulfill({ json: { options: [trip] } }),
  );
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({
      json: {
        vehicles: [
          {
            routeShortName: "SIM33C",
            directionId: 0,
            lat: 40.74,
            lon: -73.99,
            bearing: null,
            vehicleRef: "good",
            nextStopId: "board",
            trackingState: "live",
          },
          {
            routeShortName: "SIM33C",
            directionId: 0,
            lat: 40.7,
            lon: -74.01,
            bearing: null,
            vehicleRef: "passed",
            nextStopId: "mid",
            trackingState: "live",
          },
        ],
      },
    }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: "2026-12-02T12:00:00.000Z",
        fetchedAt: "2026-12-02T12:00:00.000Z",
        source: "fixture",
        routes: ["SIM33C", "SIM31"],
        vehicles: [],
      },
    }),
  );

  // The trip rides to Staten Island: the direction filter must not strip its line from the map.
  await page.goto("/");
  await pickDirection(page, "To Manhattan");
  await openInApp(page, "/plan");
  await page.getByLabel("To", { exact: true }).fill("33 Sawyer");
  await page.getByRole("option", { name: /33 sawyer/i }).click();
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-trip-route", "SIM33C");
  await expect(page.getByTestId("map-filter-bar")).toBeHidden();

  await expect.poll(() => page.locator(".bus-marker").count(), { timeout: 15_000 }).toBe(1);
  await expect.poll(async () => {
    const max = await page.locator(".network-map-host").getAttribute("data-trip-ride-max-seg-m");
    return max ? Number(max) : null;
  }, { timeout: 15_000 }).toBeLessThanOrEqual(1500);
});

test("tap card padding selects another option", async ({ page }) => {
  await mockNetworkMapApi(page);
  await page.context().setGeolocation(start);
  await page.context().grantPermissions(["geolocation"]);
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Union Square", results: [] } }),
  );
  await page.route("**/api/geocode/**", (route) => route.fulfill({ json: { results: [] } }));
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({
      json: { results: [{ label: "33 Sawyer Ave", lat: 40.608, lon: -74.153 }] },
    }),
  );
  await page.route("**/api/trip/plan?*", (route) =>
    route.fulfill({
      json: {
        options: [
          trip,
          { ...trip, routeShortName: "SIM31", boardStopName: "OTHER STOP" },
        ],
      },
    }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { source: "fixture", vehicles: [], routes: [] } }),
  );
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [] } }),
  );
  await page.goto("/plan");
  await page.getByLabel("To", { exact: true }).fill("33 Sawyer");
  await page.getByRole("option", { name: /33 sawyer/i }).click();
  const second = page.getByRole("button", { name: /SIM31/i });
  const box = await second.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box!.x + 8, box!.y + 8);
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-trip-route", "SIM31");
});