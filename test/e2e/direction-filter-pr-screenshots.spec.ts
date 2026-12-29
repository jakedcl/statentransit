import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const OUT = "/opt/cursor/artifacts/map-filter-notes";
const LABEL = process.env.SCREENSHOT_LABEL ?? "shot";

test.describe("direction filter PR screenshots", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("375×812 home after reload with To Staten Island filter", async ({ page }) => {
    test.skip(!process.env.SCREENSHOT_LABEL, "Set SCREENSHOT_LABEL to capture");
    mkdirSync(OUT, { recursive: true });

    await mockNetworkMapApi(page);
    await page.addInitScript(() => {
      localStorage.setItem("statentransit.travelDirectionFilter", "to_staten_island");
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
      );
    });
    await mockGtfsGeoNearbyStops(
      page,
      [{ stopId: "200535", name: "Victory Blvd / Mountainview Av", lat: 40.615, lon: -74.135 }],
      "to_city",
      { "200535": ["SIM3C"] },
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

await page.route("**/api/stops/monitoring?*", (r) =>
      r.fulfill({
        json: {
          "200535": {
            stopCode: "200535",
            responseTimestamp: new Date().toISOString(),
            fetchedAt: new Date().toISOString(),
            arrivals: [],
            alerts: [],
          },
        },
      }),
    );

    await page.goto("/");
    await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
    const sheet = page.locator(".sheet");
    const handle = page.locator(".sheet__handle");
    for (let i = 0; i < 4; i++) {
      if ((await sheet.getAttribute("data-snap")) === "half") break;
      await handle.click({ force: true });
      await page.waitForTimeout(200);
    }
    await page.reload();
    await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
    for (let i = 0; i < 4; i++) {
      if ((await sheet.getAttribute("data-snap")) === "half") break;
      await handle.click({ force: true });
      await page.waitForTimeout(200);
    }

    const bar = page.getByTestId("map-filter-bar");
    await expect(bar).toBeVisible({ timeout: 20_000 });
    if (LABEL.startsWith("after")) {
      await expect(bar.getByRole("button", { name: "To Staten Island", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    }

    const path = join(OUT, `${LABEL}-375x812.png`);
    await page.screenshot({ path, fullPage: false });
  });
});