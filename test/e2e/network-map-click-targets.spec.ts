import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import {
  waitForMapSettled,
  waitForNetworkMapLines,
} from "./helpers/network-map-ready";

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

/** Broadway / E 13 St — SIM33, SIM7, SIM9 (stop 404197). */
const BROADWAY_E13 = { lat: 40.7338, lon: -73.9911 };
/** Segment on SIM33 near the village without overlapping the stop hit disc. */
const SIM33_LINE_NEAR_E13 = { lat: 40.73244, lon: -73.99127 };

async function openMapDesktop(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
  await page.goto("/map");
  await waitForNetworkMapLines(page);
  return page.locator(".network-map-host");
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
  await waitForMapSettled(page);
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
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async ({ page, browserName }) => {
    test.skip(
      browserName === "webkit",
      "MapLibre stop/line click hit-testing needs Chromium WebGL; WebKit headless CI does not support this spec.",
    );
    await mockNetworkMapApi(page);
  });

  test("route line and stop picks navigate to their views", async ({ page }) => {
    const host = await openMapDesktop(page);
    await jumpTo(page, BROADWAY_E13, 15);

    await expect(host).toHaveAttribute("data-selected-route", "");

    // Shared street: every line there is offered, and the pick opens that route.
    await tapMapAt(page, SIM33_LINE_NEAR_E13);
    const choice = page.getByRole("group", { name: "Lines on this street" });
    await expect(choice).toBeVisible();
    expect(await choice.getByRole("button").count()).toBeGreaterThan(1);
    await choice.getByRole("button", { name: "Highlight SIM33 on the map" }).click();
    await expect(choice).toHaveCount(0);
    await expect(host).toHaveAttribute("data-selected-route", "SIM33");
    await expect(page).toHaveURL(/\/route\/SIM33$/);

    // Empty map on a detail view goes home and clears the highlight.
    const openWater = { lat: 40.52, lon: -74.04 };
    await jumpTo(page, openWater, 13);
    await tapMapAt(page, openWater);
    await expect(host).toHaveAttribute("data-selected-route", "");
    await expect(page).toHaveURL(/\/$/);

    await jumpTo(page, BROADWAY_E13, 15);
    await tapMapAt(page, BROADWAY_E13);
    await expect(page).toHaveURL(/\/stop\/\d+/);
    await expect(page.locator(".scene-stop-marker")).toBeAttached();

    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/$/);
    // Let the URL -> scene sync settle before forcing a selection through the test hook.
    await expect(host).toHaveAttribute("data-selected-route", "");

    await page.evaluate(() =>
      (window as unknown as { __selectNetworkRoute: (r: string | null) => void }).__selectNetworkRoute("SIM33"),
    );
    await expect(host).toHaveAttribute("data-selected-route", "SIM33");

    await jumpTo(page, BROADWAY_E13, 15);
    await tapMapAt(page, BROADWAY_E13);
    await expect(page).toHaveURL(/\/stop\/\d+/);
  });
  test("stops are not clickable while their dots are hidden (zoomed out)", async ({ page }) => {
    await openMapDesktop(page);
    // Below zoom 13 unselected stops are not drawn, so a click there must not open a stop view.
    await jumpTo(page, BROADWAY_E13, 12);
    await tapMapAt(page, BROADWAY_E13);
    await expect(page).not.toHaveURL(/\/stop\//);
  });
});