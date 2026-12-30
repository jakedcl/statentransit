import { expect, test } from "@playwright/test";
import { DOWNTOWN_HUB } from "../../config/downtown-hub.data";
import { mockGtfsGeoApi, mockNetworkMapApi } from "./helpers/mock-network-map-api";

async function mockEmbedApis(page: import("@playwright/test").Page) {
  await mockNetworkMapApi(page);
  await mockGtfsGeoApi(page);
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { ok: true, fixtureMode: false, scheduleReliable: true } }),
  );
  await page.route("**/api/routes/status*", (route) =>
    route.fulfill({ json: { scheduleReliable: true, routes: [] } }),
  );
  const boardMonitoring = (ids: string[]) => {
    const now = Date.now();
    return Object.fromEntries(
      ids.map((id, index) => [
        id,
        {
          stopCode: id,
          fetchedAt: new Date(now).toISOString(),
          responseTimestamp: new Date(now).toISOString(),
          alerts: [],
          arrivals: [
            {
              lineRef: "MTA NYCT_SIM33",
              routeShortName: "SIM33",
              directionId: 1,
              destinationName: "Staten Island",
              expectedArrivalTime: new Date(now + (5 + index) * 60_000).toISOString(),
              aimedArrivalTime: new Date(now + (5 + index) * 60_000).toISOString(),
              minutesAway: 5 + index,
              trackingState: "live",
              vehicleRef: `bus-${id}`,
              tripId: `trip-${id}`,
            },
          ],
        },
      ]),
    );
  };
  await page.route("**/api/stops/monitoring?*", (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    return route.fulfill({ json: boardMonitoring(ids) });
  });
  await page.route("**/api/live/board?*", (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    const now = new Date().toISOString();
    return route.fulfill({
      json: {
        asOf: now,
        vehicles: [],
        vehiclesFetchedAt: now,
        feedStatus: "ok",
        monitoring: boardMonitoring(ids),
        activeRoutes: ["SIM33"],
      },
    });
  });
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        vehicles: [
          {
            route: "SIM33",
            lat: 40.65,
            lon: -74.05,
            bearing: 90,
            vehicleRef: "demo-bus",
          },
        ],
        routes: ["SIM33"],
      },
    }),
  );
}

test.describe("SimBus Lite embed", () => {
  test("hides chrome and keeps nearby arrivals at the Downtown hub", async ({ page }) => {
    await mockEmbedApis(page);
    await page.goto("/?embed=1");
    await expect(page.locator(".embed-root")).toBeVisible();
    await expect(page.locator(".shell--embed")).toBeVisible();
    await expect(page.locator("#map-filter-bar")).toHaveCount(0);
    await expect(page.locator("[data-map-controls]")).toHaveCount(0);
    await expect(page.locator(".where-to-row")).toHaveCount(0);
    await expect(page.locator(".network-map-host")).toBeVisible();
    await expect(page.locator(".nearby-stops__head")).toContainText("Nearby stops");
    await expect(page.locator(".welcome-page")).toHaveCount(0);
    await expect(page.locator(".arrivals-stop-list .stop-card--arrivals").first()).toBeVisible({
      timeout: 30_000,
    });
    const mapHost = page.locator(".network-map-host");
    await expect(mapHost).toHaveAttribute("data-map-init", /.+/, { timeout: 60_000 });
    await expect(mapHost).toHaveAttribute("data-map-lat", /.+/);
    const mapLat = await mapHost.getAttribute("data-map-lat");
    expect(Number(mapLat)).toBeCloseTo(DOWNTOWN_HUB.lat, 0);
  });
});