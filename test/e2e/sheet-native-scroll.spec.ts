import { expect, test } from "@playwright/test";
import { touchSwipe } from "./helpers/sheet-touch";

const VIEWPORT = { width: 375, height: 812 };

async function mockHomeArrivals(page: import("@playwright/test").Page) {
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
  const { mockGtfsGeoNearbyStops } = await import("./helpers/mock-network-map-api");
  await mockGtfsGeoNearbyStops(page, [
    {
      stopId: "200535",
      name: "VICTORY BLVD/MOUNTAINVIEW AV",
      lat: 40.6149,
      lon: -74.1345,
    },
    {
      stopId: "203614",
      name: "BROADWAY/E 13 ST",
      lat: 40.6155,
      lon: -74.135,
    },
  ]);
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
          arrivals: [
            {
              routeShortName: "SIM3C",
              destinationName: "MIDTOWN",
              minutesAway: 5,
              vehicleRef: "a",
              trackingState: "live",
            },
          ],
          alerts: [],
        },
        "203614": { arrivals: [], alerts: [] },
      },
    }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
}

test.describe("sheet native content scroll", () => {
  test.use({
    viewport: VIEWPORT,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });

  test.beforeEach(async ({ page }) => {
    const { mockNetworkMapApi } = await import("./helpers/mock-network-map-api");
    await mockNetworkMapApi(page);
    await mockHomeArrivals(page);
    await page.goto("/");
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({
      timeout: 15_000,
    });
    const handle = page.locator(".sheet__handle");
    await handle.click();
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");
    await expect(page.locator(".sheet__content.sheet__content--scroll")).toBeVisible();
  });

  test("scrollable sheet content uses pan-y touch-action", async ({ page }) => {
    const touchAction = await page
      .locator(".sheet__content.sheet__content--scroll")
      .evaluate((el) => getComputedStyle(el).touchAction);
    expect(touchAction).toBe("pan-y");
  });

  test("in-content scroll gestures are not default-prevented", async ({ page }) => {
    const content = page.locator(".sheet__content");
    await content.evaluate((el) => {
      el.scrollTop = 80;
    });
    await page.evaluate(() => {
      (window as unknown as { __sheetMovePrevented: number }).__sheetMovePrevented = 0;
      document.querySelector(".sheet")?.addEventListener(
        "pointermove",
        (e) => {
          if (e.defaultPrevented) {
            (window as unknown as { __sheetMovePrevented: number }).__sheetMovePrevented += 1;
          }
        },
        true,
      );
    });
    const box = (await content.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height * 0.55;
    await touchSwipe(page, x, y, x, y + 120, 10);
    const prevented = await page.evaluate(
      () => (window as unknown as { __sheetMovePrevented: number }).__sheetMovePrevented,
    );
    expect(prevented).toBe(0);
  });
});