import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const NETWORK_MAP_JSON = readFileSync(
  "src/data/gtfs-network-map.json",
  "utf8",
);

test.describe("network map (live /api/network/map)", () => {
  test.setTimeout(90_000);

  async function openMapReady(page: import("@playwright/test").Page) {
    await page.route("**/api/network/map", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: NETWORK_MAP_JSON,
      }),
    );
    const mapLoaded = page.waitForResponse(
      (r) => r.url().includes("/api/network/map") && r.status() === 200,
      { timeout: 30_000 },
    );
    await page.goto("/map", { waitUntil: "domcontentloaded" });
    await mapLoaded;
    await expect(page.getByText("Couldn't load route shapes")).toHaveCount(0);
    await page.waitForSelector(".network-map-host.leaflet-container", {
      timeout: 30_000,
    });
    await page.waitForFunction(
      () =>
        document.querySelectorAll(
          ".leaflet-overlay-pane path.leaflet-interactive",
        ).length >= 20,
      { timeout: 45_000 },
    );
  }

  test("loads real shapes, zooms into NYC/SI, polylines visible", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.networkMap.hiddenRoutes");
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await openMapReady(page);

    const metrics = await page.evaluate(() => {
      const paths = document.querySelectorAll(
        ".leaflet-overlay-pane path.leaflet-interactive",
      );
      const first = paths[0] as SVGPathElement | undefined;
      const bb = first?.getBBox();
      return {
        pathCount: paths.length,
        samplePathPx:
          bb && bb.width > 0 && bb.height > 0
            ? Math.max(bb.width, bb.height)
            : 0,
      };
    });

    expect(metrics.pathCount).toBeGreaterThan(20);
    expect(metrics.samplePathPx).toBeGreaterThan(30);

    await page.screenshot({
      path: "/opt/cursor/artifacts/polish-map-default-390.png",
      fullPage: false,
    });
  });

  test("z14 stop markers and merged stop sheet", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.networkMap.hiddenRoutes");
    });
    await page.setViewportSize({ width: 390, height: 844 });

    await page.route("**/api/stops/*/monitoring", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          asOf: new Date().toISOString(),
          stopId: "x",
          stopName: "Stop",
          arrivals: [
            {
              routeShortName: "SIM3C",
              minutesAway: 4,
              destinationName: "MIDTOWN",
              vehicleRef: "v1",
            },
          ],
          alerts: [],
        }),
      });
    });

    await openMapReady(page);

    await page.evaluate(() => {
      const host = document.querySelector(".network-map-host");
      if (!host) return;
      for (const key of Object.getOwnPropertyNames(host)) {
        const v = (
          host as unknown as Record<
            string,
            { setView?: (c: [number, number], z: number) => void }
          >
        )[key];
        if (v?.setView) {
          v.setView([40.612, -74.074], 14);
          return;
        }
      }
    });
    await page.waitForTimeout(1500);
    await page.waitForSelector(".network-stop-marker", { timeout: 15_000 });

    await page.screenshot({
      path: "/opt/cursor/artifacts/polish-map-z14-markers-390.png",
      fullPage: false,
    });

    const opened = await page.evaluate(() => {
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
      if (!data || !build || !open) return false;
      const clusters = build(data);
      const cluster =
        clusters.find((c) => c.stopIds.length > 1) ?? clusters[0];
      if (!cluster) return false;
      open(cluster);
      return true;
    });
    expect(opened).toBe(true);
    await expect(page.locator(".map-card")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: "/opt/cursor/artifacts/polish-map-stop-sheet-390.png",
      fullPage: false,
    });
  });
});