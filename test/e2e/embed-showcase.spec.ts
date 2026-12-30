import { expect, test } from "@playwright/test";
import { mockGtfsGeoApi, mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { waitForNetworkMapLines } from "./helpers/network-map-ready";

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
    await waitForNetworkMapLines(page);
    await expect(mapHost).toHaveAttribute("data-map-init", /.+/, { timeout: 60_000 });
    await page.waitForTimeout(800);

    const camera = await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
        __readMapPadding?: () => { top: number; right: number; bottom: number; left: number };
      };
      const map = host?.__maplibreMap;
      if (!map || !host) return null;
      const pad = host.__readMapPadding?.() ?? { top: 0, right: 0, bottom: 0, left: 0 };
      const w = host.clientWidth;
      const h = host.clientHeight;
      const nw = map.unproject([pad.left + 8, pad.top + 8]);
      const se = map.unproject([w - pad.right - 8, h - pad.bottom - 8]);
      return {
        zoom: map.getZoom(),
        north: nw.lat,
        south: se.lat,
        west: nw.lng,
        east: se.lng,
      };
    });
    expect(camera, JSON.stringify(camera)).not.toBeNull();
    expect(camera!.zoom).toBeGreaterThanOrEqual(10);
    expect(camera!.zoom).toBeLessThanOrEqual(13.5);
    // Full SIM corridor in the map pane (not a downtown-only hub crop).
    expect(camera!.south).toBeLessThan(40.58);
    expect(camera!.north).toBeGreaterThan(40.65);
    expect(camera!.east - camera!.west).toBeGreaterThan(0.12);
  });
});