import { expect, test } from "@playwright/test";
import { mockNetworkMapApi, routeDirectionShape } from "./helpers/mock-network-map-api";

test("paints buses after a slow partial /api/vehicles response", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);

  const mid = routeDirectionShape("SIM22", 0);
  const [lat, lon] = mid[Math.floor(mid.length / 2)]!;
  const vehicle = {
    id: "load-bus-1",
    route: "SIM22",
    lineRef: "MTA NYCT_SIM22",
    directionId: 0,
    direction: "Midtown",
    lat,
    lon,
    bearing: 90,
    occupancy: null,
  };

  let calls = 0;
  await page.route("**/api/vehicles", async (route) => {
    calls++;
    if (calls === 1) {
      await new Promise((r) => setTimeout(r, 800));
      await route.fulfill({
        json: {
          fetchedAt: new Date().toISOString(),
          feedStatus: "partial",
          vehicles: [vehicle],
        },
      });
      return;
    }
    await route.fulfill({
      json: {
        fetchedAt: new Date().toISOString(),
        feedStatus: "ok",
        vehicles: [vehicle],
      },
    });
  });

  await page.goto("/map");
  await page.waitForFunction(
    () => document.querySelectorAll(".bus-marker-root").length >= 1,
    null,
    { timeout: 12_000 },
  );
  expect(calls).toBeGreaterThanOrEqual(1);
});

test("takes hours-old buses off the map when the tab wakes and the feed is slow", async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);

  const mid = routeDirectionShape("SIM22", 0);
  const [lat, lon] = mid[Math.floor(mid.length / 2)]!;
  let asleep = false;
  await page.route("**/api/vehicles", async (route) => {
    if (asleep) return; // Never answers: only the age check can clear the bus.
    await route.fulfill({
      json: {
        fetchedAt: new Date().toISOString(),
        feedStatus: "ok",
        vehicles: [
          { id: "old-bus", route: "SIM22", lineRef: "MTA NYCT_SIM22", directionId: 0, direction: "Midtown", lat, lon, bearing: 90, occupancy: null },
        ],
      },
    });
  });

  await page.goto("/map");
  await expect(page.locator(".bus-marker-root")).toHaveCount(1, { timeout: 12_000 });

  asleep = true;
  await page.clock.fastForward("04:00:00");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".bus-marker-root")).toHaveCount(0);
});
