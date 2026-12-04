import { devices, expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.use({
  browserName: "webkit",
  ...devices["iPhone 13"],
});

test.describe("network map WebKit iPhone smoke", () => {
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

  test("lines visible and legend toggle stays fast (filters only)", async ({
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
      if (!map?.getLayer("network-line-solid")) return -1;
      const hidden = ["SIM3"];
      const routeFilter = [
        "!",
        ["in", ["get", "route"], ["literal", hidden]],
      ];
      const base = ["==", ["get", "kind"], "solid"];
      const t0 = performance.now();
      for (let i = 0; i < 20; i++) {
        map.setFilter("network-line-solid", ["all", base, routeFilter]);
        map.setFilter("network-line-solid", base);
      }
      return (performance.now() - t0) / 20;
    });
    expect(filterOnlyMs).toBeGreaterThan(0);
    expect(filterOnlyMs).toBeLessThan(50);

    const uiToggleMs = await page.evaluate(async () => {
      const t0 = performance.now();
      (
        window as unknown as { __benchToggleRoute?: (r: string) => void }
      ).__benchToggleRoute?.("SIM3");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      (
        window as unknown as { __benchToggleRoute?: (r: string) => void }
      ).__benchToggleRoute?.("SIM3");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - t0;
    });
    // Filter-only setFilter is the perf contract. The UI path includes two
    // double-rAF waits, which are often >250ms on CI WebKit (967ms observed).
    expect(uiToggleMs).toBeLessThan(2000);
  });
});