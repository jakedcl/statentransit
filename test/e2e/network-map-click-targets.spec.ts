import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

/** Broadway / E 13 St — SIM33, SIM7, SIM9 (stop 404197). */
const BROADWAY_E13 = { lat: 40.7338, lon: -73.9911 };
/** Segment on SIM33 near the village without overlapping the stop hit disc. */
const SIM33_LINE_NEAR_E13 = { lat: 40.73244, lon: -73.99127 };

async function openMapDesktop(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
  await page.goto("/map");
  const host = page.locator(".network-map-host");
  await expect(host).toHaveAttribute("data-map-lines", "maplibre", { timeout: 30_000 });
  await page.waitForFunction(() => {
    const m = (document.querySelector(".network-map-host") as MapHost)?.__maplibreMap;
    return Boolean(m?.loaded() && m.querySourceFeatures("network-lines").length > 0);
  });
  return host;
}

async function jumpTo(page: Page, at: { lat: number; lon: number }, zoom: number) {
  await page.evaluate(
    ({ lat, lon, zoom }) => {
      (document.querySelector(".network-map-host") as MapHost).__maplibreMap?.jumpTo({
        center: [lon, lat],
        zoom,
      });
    },
    { ...at, zoom },
  );
  await page.waitForFunction(() => {
    const m = (document.querySelector(".network-map-host") as MapHost)?.__maplibreMap;
    return Boolean(m?.loaded() && !m.isMoving());
  });
}

async function tapMapAt(page: Page, at: { lat: number; lon: number }) {
  const pt = await page.evaluate(({ lat, lon }) => {
    const host = document.querySelector(".network-map-host") as MapHost;
    const p = host.__maplibreMap!.project([lon, lat]);
    const box = host.getBoundingClientRect();
    return { x: box.left + p.x, y: box.top + p.y };
  }, at);
  await page.mouse.click(pt.x, pt.y);
}

test.describe("map clicks on faded network (desktop)", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
  });

  test("route line, gray stop, and blue-ring stop open highlight or card", async ({ page }) => {
    const host = await openMapDesktop(page);
    await jumpTo(page, BROADWAY_E13, 15);

    await expect(host).toHaveAttribute("data-selected-route", "");

    await tapMapAt(page, SIM33_LINE_NEAR_E13);
    await expect(host).toHaveAttribute("data-selected-route", /^SIM/);
    await expect(page).toHaveURL(/[?&]route=SIM/);

    const openWater = { lat: 40.52, lon: -74.04 };
    await jumpTo(page, openWater, 13);
    await tapMapAt(page, openWater);
    await expect(host).toHaveAttribute("data-selected-route", "");

    await jumpTo(page, BROADWAY_E13, 15);
    await tapMapAt(page, BROADWAY_E13);
    await expect(page.locator(".map-card--stop")).toBeVisible();
    await expect(page.locator(".map-card--stop")).toContainText(/13\s*St/i);

    await page.getByRole("button", { name: "Close selection" }).click();
    await expect(page.locator(".map-card--stop")).toHaveCount(0);

    await page.getByRole("button", { name: "Expand panel" }).click();
    await page.getByRole("button", { name: "Highlight SIM33 on the map" }).click();
    await expect(host).toHaveAttribute("data-selected-route", "SIM33");

    await jumpTo(page, BROADWAY_E13, 15);
    await tapMapAt(page, BROADWAY_E13);
    await expect(page.locator(".map-card--stop")).toBeVisible();
  });
});