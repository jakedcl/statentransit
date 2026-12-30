import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi, routeArrivalsPollBatchStatic } from "./helpers/mock-network-map-api";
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
  await routeArrivalsPollBatchStatic(page, {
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
      });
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
    const coords = await content.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        x: r.left + r.width / 2,
        y: r.top + Math.min(r.height * 0.55, r.height - 24),
      };
    });
    await touchSwipe(
      page,
      coords.x,
      coords.y,
      coords.x,
      coords.y + 120,
      10,
      16,
      ".sheet__content",
    );
    const prevented = await page.evaluate(
      () => (window as unknown as { __sheetMovePrevented: number }).__sheetMovePrevented,
    );
    expect(prevented).toBe(0);
  });
});