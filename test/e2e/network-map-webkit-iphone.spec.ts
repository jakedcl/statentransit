import { devices, expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.use({
  browserName: "webkit",
  ...devices["iPhone 13"],
});

test.describe("network map WebKit iPhone smoke", () => {
  test.describe.configure({ retries: process.env.CI ? 2 : 0 });

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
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
  });

  test("lines visible and route highlight stays fast (filters only)", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(String(err)));

    await page.goto("/map");
    await page.waitForFunction(
      () => {
        const host = document.querySelector(".network-map-host");
        const m = (
          host as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map }
        )?.__maplibreMap;
        return Boolean(
          host &&
            host.offsetHeight > 200 &&
            host.getAttribute("data-map-lines") === "maplibre" &&
            m?.loaded() &&
            (m.querySourceFeatures("network-lines").length ?? 0) > 0,
        );
      },
      { timeout: 45_000 },
    );

    expect(pageErrors).toEqual([]);

    const filterOnlyMs = await page.evaluate(() => {
      const map = (
        document.querySelector(".network-map-host") as HTMLElement & {
          __maplibreMap?: import("maplibre-gl").Map;
        }
      ).__maplibreMap;
      if (!map?.getLayer("network-line-highlight")) return -1;
      const t0 = performance.now();
      for (let i = 0; i < 20; i++) {
        map.setFilter("network-line-highlight", ["==", ["get", "route"], "SIM3"]);
        map.setFilter("network-line-highlight", ["==", ["get", "route"], ""]);
      }
      return (performance.now() - t0) / 20;
    });
    expect(filterOnlyMs).toBeGreaterThan(0);
    expect(filterOnlyMs).toBeLessThan(50);

    const uiToggleMs = await page.evaluate(async () => {
      const t0 = performance.now();
      const select = (
        window as unknown as { __selectNetworkRoute?: (r: string | null) => void }
      ).__selectNetworkRoute;
      select?.("SIM3");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      select?.(null);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - t0;
    });
    // Filter-only setFilter is the perf contract. The UI path includes two
    // double-rAF waits, which are often >250ms on CI WebKit (967ms observed).
    expect(uiToggleMs).toBeLessThan(2000);
  });
});