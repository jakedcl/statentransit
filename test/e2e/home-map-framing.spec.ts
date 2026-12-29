import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { waitForNetworkMapLines } from "./helpers/network-map-ready";

type MapHost = HTMLElement & {
  __maplibreMap?: import("maplibre-gl").Map;
  __readMapPadding?: () => { top: number; right: number; bottom: number; left: number };
};

test.use({ viewport: { width: 375, height: 812 }, isMobile: true });

test("location-off home frames the SIM corridor above the sheet", async ({ page }) => {
  await page.context().clearPermissions();
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
  });
  await mockNetworkMapApi(page);
  await page.goto("/");
  await waitForNetworkMapLines(page);
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/);
  await page.waitForFunction(() => {
    const host = document.querySelector(".network-map-host") as MapHost | null;
    const pad = host?.__readMapPadding?.();
    return (pad?.bottom ?? 0) >= 300;
  });
  await page.waitForTimeout(700);

  const camera = await page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as MapHost | null;
    const map = host?.__maplibreMap;
    if (!map || !host) return null;
    const pad = host.__readMapPadding?.() ?? { top: 0, right: 0, bottom: 0, left: 0 };
    const w = host.clientWidth;
    const h = host.clientHeight;
    const nw = map.unproject([pad.left + 8, pad.top + 8]);
    const se = map.unproject([w - pad.right - 8, h - pad.bottom - 8]);
    return {
      zoom: map.getZoom(),
      minZoom: map.getMinZoom(),
      paddingBottom: pad.bottom,
      north: nw.lat,
      south: se.lat,
      west: nw.lng,
      east: se.lng,
    };
  });
  expect(camera, JSON.stringify(camera)).not.toBeNull();
  expect(camera!.paddingBottom).toBeGreaterThanOrEqual(300);
  expect(camera!.zoom).toBeGreaterThanOrEqual(10);
  expect(camera!.zoom).toBeLessThanOrEqual(13.5);
  expect(camera!.minZoom).toBeGreaterThanOrEqual(10);
  // Visible strip should cover much of the corridor (full height rarely fits at half-sheet).
  expect(camera!.south).toBeLessThan(40.58);
  expect(camera!.north).toBeGreaterThan(40.65);
  expect(camera!.east - camera!.west).toBeGreaterThan(0.12);
  expect(camera!.north - camera!.south).toBeGreaterThan(0.08);
});