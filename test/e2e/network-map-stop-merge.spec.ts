import { test, expect } from "@playwright/test";
import { MOCK_NETWORK_MAP } from "./network-map-fixtures";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const MERGED_MAP = {
  ...MOCK_NETWORK_MAP,
  stops: {
    "200535": ["Hylan Blvd / Richmond Ave", 40.612, -74.074],
    "200536": ["Hylan Blvd / Richmond Ave", 40.61202, -74.07401],
  },
  routes: {
    SIM3C: {
      directions: [
        { directionId: 0, shapeRef: "sim3c0", stopIds: ["200535"] },
      ],
    },
    SIM3: {
      directions: [
        { directionId: 0, shapeRef: "sim3c0", stopIds: ["200536"] },
      ],
    },
  },
};

test("merged stop cluster opens one stop view for all merged ids", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.networkMap.hiddenRoutes");
  });

  await mockNetworkMapApi(page, JSON.stringify(MERGED_MAP));

  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        routes: ["SIM3C", "SIM3"],
        vehicles: [],
      }),
    }),
  );

  const sim3c = {
    routeShortName: "SIM3C",
    minutesAway: 3,
    destinationName: "MIDTOWN",
    expectedArrivalTime: "2026-12-02T22:16:01Z",
    vehicleRef: "v1",
    trackingState: "live",
    occupancy: { loadFactor: "fewSeatsAvailable" },
  };
  const mkArrivals = (firstStop: boolean) => ({
    arrivals: firstStop
      ? [sim3c, { ...sim3c, minutesAway: 12, expectedArrivalTime: "2026-12-02T22:25:00Z", vehicleRef: "v2" }]
      : [{ ...sim3c, expectedArrivalTime: "2026-12-02T22:16:09Z" }, { ...sim3c, routeShortName: "SIM3", minutesAway: 7 }],
    alerts: [],
  });

  await page.route("**/api/stops/200535", (route) =>
    route.fulfill({
      json: {
        id: "200535",
        code: "200535",
        name: "HYLAN BL/RICHMOND AV",
        lat: 40.612,
        lon: -74.074,
        direction: null,
        routes: [],
      },
    }),
  );
  await page.route("**/api/stops/200535/monitoring", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(mkArrivals(true)),
    }),
  );
  await page.route("**/api/stops/200536/monitoring", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(mkArrivals(false)),
    }),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  const mapLoaded = page.waitForResponse((r) => {
    const path = new URL(r.url()).pathname;
    return path.includes("/api/network/map") || path.includes("/data/network-map-");
  });
  await page.goto("/map?zoom=14");
  await mapLoaded;
  await page
    .locator(".network-map-host[data-map-lines='maplibre']")
    .waitFor({ state: "attached" });

  await page.waitForFunction(
    () =>
      typeof (window as unknown as { __buildNetworkStopClusters?: unknown })
        .__buildNetworkStopClusters === "function" &&
      (window as unknown as { __lastNetworkMapData?: unknown })
        .__lastNetworkMapData != null,
  );

  const mergedIds = await page.evaluate(() => {
    const w = window as unknown as {
      __lastNetworkMapData?: Parameters<
        NonNullable<typeof window.__buildNetworkStopClusters>
      >[0];
      __buildNetworkStopClusters?: (
        data: NonNullable<typeof w.__lastNetworkMapData>,
      ) => { stopIds: string[] }[];
    };
    const data = w.__lastNetworkMapData;
    const build = w.__buildNetworkStopClusters;
    if (!data || !build) return [];
    const cluster = build(data).find((c) => c.stopIds.length > 1);
    return cluster?.stopIds ?? [];
  });

  expect(mergedIds.sort()).toEqual(["200535", "200536"]);

  await page.evaluate(() => {
    const w = window as unknown as {
      __lastNetworkMapData?: Parameters<
        NonNullable<typeof window.__buildNetworkStopClusters>
      >[0];
      __buildNetworkStopClusters?: (
        data: NonNullable<typeof w.__lastNetworkMapData>,
      ) => { key: string; name: string; stopIds: string[] }[];
      __openStopCluster?: (c: {
        key: string;
        name: string;
        stopIds: string[];
      }) => void;
    };
    const data = w.__lastNetworkMapData;
    const build = w.__buildNetworkStopClusters;
    const open = w.__openStopCluster;
    if (!data || !build || !open) return;
    const cluster = build(data).find((c) => c.stopIds.length > 1);
    if (cluster) open(cluster);
  });

  // A merged cluster opens one stop view that carries every merged id.
  await expect(page).toHaveURL(/\/stop\/200535\?stops=200535,200536$/);
  await expect(page.locator(".scene-stop-marker")).toBeAttached();
  // The view lists arrivals for all ids in ?stops= under one card.
  await expect(page.locator(".stop-card--arrivals")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".stop-route-group")).toHaveCount(2);
  const route = page.locator(".stop-route-group[aria-label='SIM3C arrivals']");
  await expect(route.locator("a.route-bullet-link")).toHaveCount(1);
  // The same bus (v1) reported by both stops shows once.
  await expect(route.locator(".stop-route-group__row")).toHaveCount(1);
  await expect(
    route.getByRole("img", { name: "3 minutes, 12 minutes" }),
  ).toBeVisible();
  await expect(page.locator(".stop-card--arrivals")).not.toContainText("To Manhattan");

  await page.screenshot({
    path: "/opt/cursor/artifacts/map-stop-sheet-390.png",
    fullPage: false,
  });
});