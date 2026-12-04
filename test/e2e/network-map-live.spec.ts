import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { tapMapStop } from "./map-stop-tap";

const NETWORK_MAP_JSON = readFileSync(
  "src/data/gtfs-network-map.json",
  "utf8",
);

test.describe("network map (live /api/network/map)", () => {
  test.setTimeout(90_000);

  async function openMapReady(page: import("@playwright/test").Page, path = "/map") {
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
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await mapLoaded;
    await expect(page.getByText("Couldn't load route shapes")).toHaveCount(0);
    await page
      .locator(".network-map-host[data-map-lines='maplibre']")
      .waitFor({ state: "attached", timeout: 30_000 });
    await page.waitForFunction(
      () => {
        const canvas = document.querySelector(
          ".network-map-host .maplibregl-canvas",
        ) as HTMLCanvasElement | null;
        return Boolean(canvas && canvas.width > 0 && canvas.height > 0);
      },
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
    await page.waitForFunction(
      () => {
        const host = document.querySelector(".network-map-host") as HTMLElement & {
          __maplibreMap?: import("maplibre-gl").Map;
        };
        const map = host.__maplibreMap;
        return Boolean(map?.loaded());
      },
      { timeout: 15_000 },
    );
    await page.waitForFunction(
      () => {
        const host = document.querySelector(".network-map-host") as HTMLElement & {
          __maplibreMap?: import("maplibre-gl").Map;
        };
        const map = host.__maplibreMap;
        return (map?.querySourceFeatures("network-lines").length ?? 0) > 5;
      },
      { timeout: 30_000 },
    );

    const metrics = await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      };
      const map = host.__maplibreMap;
      const canvas = document.querySelector(
        ".network-map-host .maplibregl-canvas",
      ) as HTMLCanvasElement | null;
      const sourceFeats = map?.querySourceFeatures("network-lines") ?? [];
      return {
        busMarkers: document.querySelectorAll(".bus-marker").length,
        domNodes: document.querySelectorAll("*").length,
        mapCanvas: Boolean(canvas && canvas.width > 0),
        lineFeatures: sourceFeats.length,
      };
    });

    expect(metrics.mapCanvas).toBe(true);
    expect(metrics.lineFeatures).toBeGreaterThan(5);
    expect(metrics.busMarkers).toBeLessThan(300);
    expect(metrics.domNodes).toBeLessThan(3000);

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

    await openMapReady(page, "/map?zoom=14");
    const map = page.getByRole("application", { name: "SIM express network map" });
    await expect(map).toHaveAttribute("data-map-zoom", "14", { timeout: 15_000 });
    await expect(map).toHaveAttribute("data-map-lines", "maplibre");

    await page.screenshot({
      path: "/opt/cursor/artifacts/polish-map-z14-markers-390.png",
      fullPage: false,
    });

    const mapPayload = JSON.parse(NETWORK_MAP_JSON) as {
      stops: Record<string, [string, number, number] | [string, number, number, number]>;
    };
    const firstStop = Object.values(mapPayload.stops)[0];
    await tapMapStop(page, firstStop[1], firstStop[2]);
    await expect(page.locator(".map-card")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: "/opt/cursor/artifacts/polish-map-stop-sheet-390.png",
      fullPage: false,
    });
  });
});