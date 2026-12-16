import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { waitForMapSettled, waitForNetworkMapLines } from "./helpers/network-map-ready";
import { waitE2eMapPaddingReady } from "./helpers/map-viewport-padding";

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

test.use({ viewport: { width: 375, height: 812 }, isMobile: true });

test("location-off home frames Staten Island above the sheet", async ({ page }) => {
  await page.context().clearPermissions();
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
  });
  await mockNetworkMapApi(page);
  await page.goto("/");
  await waitForNetworkMapLines(page);
  await waitE2eMapPaddingReady(page);
  await waitForMapSettled(page);
  await page.waitForTimeout(700);
  await waitForMapSettled(page);

  const camera = await page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as MapHost | null;
    const map = host?.__maplibreMap;
    if (!map) return null;
    const c = map.getCenter();
    const pad = map.getPadding();
    return {
      lat: c.lat,
      zoom: map.getZoom(),
      padding: { top: pad.top, bottom: pad.bottom },
    };
  });
  expect(camera, JSON.stringify(camera)).not.toBeNull();
  expect(camera!.lat).toBeCloseTo(40.515, 2);
  expect(camera!.zoom).toBeCloseTo(9.85, 1);
});