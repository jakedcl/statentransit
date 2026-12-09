import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

async function mockMapRoutes(page: import("@playwright/test").Page) {
  await mockNetworkMapApi(page);
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        routes: [],
        vehicles: [],
      },
    }),
  );
}

async function domMetrics(page: import("@playwright/test").Page) {
  return page.evaluate(() => ({
    busMarkers: document.querySelectorAll(".bus-marker").length,
    maplibreMarkers: document.querySelectorAll(".maplibregl-marker").length,
    legacyRouteCanvas: document.querySelectorAll(".leaflet-network-lines-canvas")
      .length,
    legacyStopCanvas: document.querySelectorAll(".leaflet-network-stops-canvas")
      .length,
    domNodes: document.querySelectorAll("*").length,
  }));
}

test.describe("map DOM budget (390×844)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.networkMap.hiddenRoutes");
    });
    await mockMapRoutes(page);
  });

  test("home map (/map redirects here) stays under marker and DOM targets", async ({ page }) => {
    await page.goto("/map");
    await page.locator(".network-map-host[data-map-lines='maplibre']").waitFor({
      state: "attached",
    });
    await page.waitForTimeout(300);
    const metrics = await domMetrics(page);
    expect(metrics.legacyRouteCanvas).toBe(0);
    expect(metrics.legacyStopCanvas).toBe(0);
    expect(metrics.maplibreMarkers).toBeLessThan(300);
    expect(metrics.domNodes).toBeLessThan(3000);
  });

  test("home map with arrivals in the sheet stays light", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: 40.6149,
          lon: -74.1345,
          at: new Date().toISOString(),
        }),
      );
    });
    await page.route("**/api/stops/nearby*", (route) =>
      route.fulfill({
        json: {
          asOf: new Date().toISOString(),
          commute: "to_city",
          stops: [
            {
              stopId: "200535",
              name: "Victory Blvd / Mountainview Av",
              lat: 40.6149,
              lon: -74.1345,
              walkMinutes: 2,
              distanceMeters: 55,
              directionLabel: "To Manhattan",
            },
          ],
        },
      }),
    );
    await page.route("**/api/stops/monitoring?*", (route) =>
      route.fulfill({ json: {} }),
    );
    await page.goto("/");
    await page.waitForSelector(".network-map-host[data-map-lines='maplibre']");
    await page.waitForTimeout(300);
    const metrics = await domMetrics(page);
    expect(metrics.legacyRouteCanvas).toBe(0);
    expect(metrics.maplibreMarkers).toBeLessThan(50);
    expect(metrics.domNodes).toBeLessThan(2500);
  });
});