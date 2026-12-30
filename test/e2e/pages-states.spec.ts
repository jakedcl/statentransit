import { test, expect } from "@playwright/test";
import { mockGtfsGeoApi, mockGtfsGeoNearbyStops, routeArrivalsPollBatchStatic } from "./helpers/mock-network-map-api";
import { directionButton, openInApp, pickDirection } from "./helpers/filters";

test.describe("404 and error boundary", () => {
  test("404 page copy and secondary link", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  await mockGtfsGeoApi(page);
    await page.goto("/nope");
    await expect(page).toHaveTitle(/Not found · SimBus/);
    await expect(page.getByText("That page isn't here.")).toBeVisible();
    const arrivals = page.getByRole("link", { name: "Go to Arrivals" });
    await expect(arrivals).toHaveClass(/ui-btn--secondary/);
    await expect(arrivals).toHaveAttribute("href", "/");
  });

  test("error boundary shows reload UI", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?e2e_throw=1");
    await expect(page.getByText("Something broke.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
  });
});

test.describe("stop and route views", () => {
  test("stop view title from API", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/stops/203608", (route) =>
      route.fulfill({
        json: {
          id: "203608",
          code: "203608",
          name: "SOUTH GANNON AV/WILLOWBROOK RD",
          lat: 40.61,
          lon: -74.15,
          direction: null,
          routes: [{ id: "1", shortName: "SIM3C", longName: "", color: null, textColor: null }],
        },
      }),
    );
    await page.route("**/api/stops/203608/monitoring", (route) =>
      route.fulfill({
        json: {
          stopCode: "203608",
          responseTimestamp: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          arrivals: [],
          alerts: [],
        },
      }),
    );
    await page.route("**/api/routes/status*", (route) =>
      route.fulfill({ json: { routes: [] } }),
    );
    await page.goto("/stop/203608");
    await expect(page).toHaveTitle(/South Gannon Av.*SimBus/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      /South Gannon/i,
    );
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
  });

  test("stop view shows travel direction in the header", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockGtfsGeoApi(page);
    await page.route("**/api/stops/200537", (route) =>
      route.fulfill({
        json: {
          id: "200537",
          code: "200537",
          name: "VICTORY BLVD/MANOR RD",
          lat: 40.6142,
          lon: -74.1335,
          direction: null,
          routes: [],
        },
      }),
    );
    await page.route("**/api/stops/200537/monitoring", (route) =>
      route.fulfill({
        json: {
          stopCode: "200537",
          responseTimestamp: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          arrivals: [],
          alerts: [],
        },
      }),
    );
    await page.route("**/api/routes/status*", (route) =>
      route.fulfill({ json: { routes: [] } }),
    );
    await page.goto("/stop/200537");
    await expect(page.locator(".stop-view .detail-meta")).toContainText("To Manhattan");
    await expect(page.locator(".stop-view .detail-meta")).toContainText("Stop 200537");
  });

  test("a one-way stop shows its own direction over the opposite filter", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockGtfsGeoApi(page);
    await page.route("**/api/stops/200537", (route) =>
      route.fulfill({
        json: {
          id: "200537",
          code: "200537",
          name: "VICTORY BLVD/MANOR RD",
          lat: 40.6142,
          lon: -74.1335,
          direction: null,
          routes: [],
        },
      }),
    );
    await page.goto("/");
    await pickDirection(page, "To Staten Island");
    await openInApp(page, "/stop/200537");
    const button = directionButton(page);
    await expect(page.locator(".stop-view .detail-meta")).toContainText("To Manhattan");
    await expect(button).toHaveAccessibleName("Travel direction: To Manhattan");
    // Still a working button here, and leaving brings the picked filter back.
    await button.click();
    await expect(button).toHaveAccessibleName("Travel direction: To Staten Island");
    await button.click();
    await expect(button).toHaveAccessibleName("Travel direction: Both");
    await page.getByRole("button", { name: "Go home" }).click();
    await expect(button).toHaveAccessibleName("Travel direction: To Staten Island");
  });

  test("route view shows the bus under its stop and meets tap size", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/routes/SIM33C/vehicles", (route) =>
      route.fulfill({
        json: {
          lineRef: "SIM33C",
          responseTimestamp: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          vehicles: [
            {
              vehicleRef: "bus-1",
              routeShortName: "SIM33C",
              destinationName: "Midtown",
              currentStopName: "Hylan Blvd / Richmond Av",
              numberOfStopsAway: 2,
              distanceFromStopMeters: 100,
              proximityText: null,
              nextStopId: "200535",
              minutesAway: 3,
              occupancy: null,
              trackingState: "live",
              observationAgeSeconds: 10,
            },
          ],
          alerts: [],
        },
      }),
    );
    await page.route("**/api/routes/SIM33C/layout", (route) =>
      route.fulfill({
        json: {
          route: "SIM33C",
          directions: [
            {
              directionId: 0,
              directionLabel: "To Midtown",
              stops: [{ stopId: "200535", name: "HYLAN BL/RICHMOND AV" }],
            },
          ],
        },
      }),
    );
    await page.route("**/api/alerts*", (route) =>
      route.fulfill({ json: { alerts: [] } }),
    );
    await page.goto("/route/SIM33C?bus=bus-1");
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Route SIM33C");
    await expect(page.getByRole("tab")).toHaveCount(0);
    const stops = page.getByRole("region", { name: "Stops" });
    await expect(
      stops.locator(".route-timeline__stop", { hasText: "Hylan" }).locator(".route-bus--selected"),
    ).toHaveCount(1);
    await expect(stops.getByRole("link", { name: /Hylan Bl/i })).toHaveAttribute(
      "href",
      "/stop/200535",
    );
    const back = await page.getByRole("button", { name: "Back" }).boundingBox();
    expect(back?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(back?.width ?? 0).toBeGreaterThanOrEqual(44);
  });

  test("route view says so for a route outside SIM", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/routes/B63/**", (route) =>
      route.fulfill({ status: 404, json: { error: "not found" } }),
    );
    await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
    await page.goto("/route/B63");
    await expect(page.getByText("We couldn't find route B63.")).toBeVisible();
  });
});

test("show nearest loads unlimited nearby stops", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockGtfsGeoNearbyStops(page, [
    {
      stopId: "200535",
      name: "Victory Blvd / Mountainview Av",
      lat: 40.6149,
      lon: -74.1345,
    },
  ]);
  await routeArrivalsPollBatchStatic(page, {
        "200535": {
          arrivals: [],
          alerts: [],
        },
      });
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6437,
        lon: -74.0777,
        at: new Date().toISOString(),
      }),
    );
  });
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        vehicles: [],
        routes: [],
      },
    }),
  );
  await page.goto("/");
  await expect(page.locator(".arrivals-far-note")).toContainText(
    "No SIM stops within 0.75 mi.",
  );
  await expect(page.getByText("Victory Blvd")).toBeVisible();
});

test("desktop arrivals uses a 400px sidebar over a full-bleed map", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockGtfsGeoNearbyStops(page, []);
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { asOf: new Date().toISOString(), vehicles: [], routes: [] } }),
  );
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
    );
  });
  await page.goto("/");
  await expect(page.locator(".arrivals-panel-body")).toBeVisible();
  const panel = page.locator(".sheet");
  await expect(panel).toHaveAttribute("data-snap", "sidebar");
  const box = await panel.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(395);
  expect(box?.width ?? 0).toBeLessThan(405);
  expect(box?.height ?? 0).toBe(800);
  // Desktop map column sits to the right of the 400px sidebar.
  const map = page.locator(".network-map-host");
  const mapBox = await map.boundingBox();
  expect(mapBox?.width ?? 0).toBeGreaterThan(870);
  expect(mapBox?.width ?? 0).toBeLessThan(890);
  expect(mapBox?.x ?? 0).toBeGreaterThan(395);
  expect(mapBox?.x ?? 0).toBeLessThan(405);
});