import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const NETWORK_MAP_JSON = readFileSync(
  "src/data/gtfs-network-map.json",
  "utf8",
);

test.describe("network map MapLibre render", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/network/map", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: NETWORK_MAP_JSON,
      }),
    );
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
  });

  test("map host has height, zoom control, and route GeoJSON source", async ({
    page,
  }) => {
    await page.goto("/map");
    const map = page.locator(".network-map-host");
    await map.waitFor({ state: "attached" });
    await expect(map).toHaveAttribute("data-map-lines", "maplibre", {
      timeout: 20_000,
    });

    await page.waitForFunction(
      () => {
        const host = document.querySelector(
          ".network-map-host",
        ) as HTMLElement | null;
        const m = (host as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map })
          ?.__maplibreMap;
        return Boolean(host && host.offsetHeight > 200 && m?.loaded());
      },
      { timeout: 25_000 },
    );

    await expect(page.locator(".maplibregl-ctrl-zoom-in")).toBeAttached();

    const metrics = await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      };
      const m = host.__maplibreMap;
      if (!m) return { ok: false };
      return {
        ok: true,
        loaded: m.loaded(),
        hostH: host.offsetHeight,
        lineFeatures: m.querySourceFeatures("network-lines").length,
        tilesLoaded: m.areTilesLoaded(),
      };
    });

    expect(metrics.ok).toBe(true);
    expect(metrics.loaded).toBe(true);
    expect(metrics.hostH).toBeGreaterThan(200);
    expect(metrics.lineFeatures).toBeGreaterThan(50);
    expect(metrics.tilesLoaded).toBe(true);
  });

  test("map canvas has usable size after layout", async ({ page }) => {
    await page.goto("/map");
    await page.waitForFunction(
      () => {
        const host = document.querySelector(
          ".network-map-host",
        ) as HTMLElement | null;
        const canvas = document.querySelector(
          ".network-map-host .maplibregl-canvas",
        ) as HTMLCanvasElement | null;
        const m = (host as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map })
          ?.__maplibreMap;
        return Boolean(
          host &&
            host.offsetHeight > 200 &&
            canvas &&
            canvas.height > 200 &&
            m?.areTilesLoaded(),
        );
      },
      { timeout: 25_000 },
    );
  });
});