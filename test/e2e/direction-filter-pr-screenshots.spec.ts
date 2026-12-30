import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "@playwright/test";
import {
  mockGtfsGeoNearbyStops,
  mockNetworkMapApi,
  routeArrivalsPollBatchStatic,
} from "./helpers/mock-network-map-api";
import { pickDirection } from "./helpers/filters";

const OUT = "/opt/cursor/artifacts/map-filter-notes";
const LABEL = process.env.SCREENSHOT_LABEL ?? "shot";

test.describe("direction filter PR screenshots", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("375×812 home with To Staten Island filter", async ({ page }) => {
    test.skip(!process.env.SCREENSHOT_LABEL, "Set SCREENSHOT_LABEL to capture");
    mkdirSync(OUT, { recursive: true });

    await mockNetworkMapApi(page);
    await page.addInitScript(() => {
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
    await routeArrivalsPollBatchStatic(page, {
      "200535": {
        stopCode: "200535",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        arrivals: [],
        alerts: [],
      },
    });

    await page.goto("/");
    await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 60_000 });
    const sheet = page.locator(".sheet");
    const handle = page.locator(".sheet__handle");
    for (let i = 0; i < 4; i++) {
      if ((await sheet.getAttribute("data-snap")) === "half") break;
      await handle.click({ force: true });
      await page.waitForTimeout(200);
    }
    await pickDirection(page, "To Staten Island");

    const path = join(OUT, `${LABEL}-375x812.png`);
    await page.screenshot({ path, fullPage: false });
  });
});