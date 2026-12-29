import { mkdirSync } from "node:fs";
import { test } from "@playwright/test";
import {
  mockGtfsGeoNearbyStops,
  mockNetworkMapLinesOnly,
  NETWORK_MAP_FULL_JSON,
} from "./helpers/mock-network-map-api";

const OUT = process.env.GRACEFUL_DEGRADE_SCREENSHOT_DIR ?? "/opt/cursor/artifacts";

test.describe.configure({ mode: "serial" });

test.skip(() => process.env.GRACEFUL_DEGRADE_SCREENSHOTS !== "1");

test("capture mobile screenshots for graceful degradation PR", async ({ browser }) => {
  mkdirSync(OUT, { recursive: true });
  const viewport = { width: 375, height: 812 };

  const init = async (context: import("@playwright/test").BrowserContext) => {
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem("statentransit.resetGeoCache", "1");
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: 40.6087,
          lon: -74.153,
          at: new Date().toISOString(),
        }),
      );
    });
    return page;
  };

  const monitoringOk = async (page: import("@playwright/test").Page) => {
    await page.route("**/api/health", (route) =>
      route.fulfill({ json: { fixtureMode: false } }),
    );
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({ json: { vehicles: [] } }),
    );
    await mockGtfsGeoNearbyStops(
      page,
      [{ stopId: "200535", name: "Victory Blvd / Stop", lat: 40.6087, lon: -74.153 }],
      "to_city",
      { "200535": "SIM3C" },
    );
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
            stopCode: "200535",
            arrivals: [
              {
                routeShortName: "SIM3C",
                directionId: 0,
                destinationName: "Manhattan",
                minutesAway: 6,
                trackingState: "live",
                vehicleRef: "v1",
              },
            ],
            alerts: [],
          },
        },
      }),
    );
    await page.route("**/api/network/map", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: NETWORK_MAP_FULL_JSON,
      }),
    );
    await mockNetworkMapLinesOnly(page);
  };

  {
    const context = await browser.newContext({ viewport });
    const page = await init(context);
    await monitoringOk(page);
    await page.goto("/");
    await page.waitForSelector(".arrival-row");
    await context.setOffline(true);
    await page.waitForSelector(".ui-banner");
    await page.screenshot({
      path: `${OUT}/mobile-offline-stale-arrivals-375.png`,
      fullPage: true,
    });
    await context.close();
  }

  {
    const context = await browser.newContext({ viewport });
    const page = await init(context);
    await page.route("**/api/health", (route) =>
      route.fulfill({ json: { fixtureMode: false } }),
    );
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({ json: { vehicles: [] } }),
    );
    await mockGtfsGeoNearbyStops(
      page,
      [{ stopId: "200535", name: "Victory Blvd / Stop", lat: 40.6087, lon: -74.153 }],
      "to_city",
      { "200535": "SIM3C" },
    );
    await page.route("**/api/stops/monitoring?*", (route) =>
      route.fulfill({ status: 500, body: "fail" }),
    );
    await page.route("**/api/network/map", (route) => route.abort("failed"));
    await page.route("**/api/network/lines", (route) => route.abort("failed"));
    await page.goto("/");
    await page.waitForSelector("text=Arrivals didn’t load.");
    await page.waitForSelector("text=Map lines didn’t load. Retry.");
    await page.screenshot({
      path: `${OUT}/mobile-api-failure-arrivals-375.png`,
      fullPage: true,
    });
    await context.close();
  }
});