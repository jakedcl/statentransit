import { expect, test, type Page } from "@playwright/test";
import {
  mockGtfsGeoNearbyStops,
  mockNetworkMapApi,
  routeArrivalsPollBatchStatic,
} from "./helpers/mock-network-map-api";
import { openLayersPanel } from "./helpers/layers-panel";

type Move = { el: string; from: string };
type MotionWindow = Window & { __moves: Move[] };

const STOPS = [0, 1].map((i) => ({
  stopId: String(200535 + i),
  name: `Victory Blvd / Stop ${i}`,
  lat: 40.6087,
  lon: -74.153 + i * 0.0001,
}));

/** Record every scripted animation: which element, and where it starts from. */
async function openHome(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.userLocation", JSON.stringify({
      lat: 40.6087, lon: -74.153, at: new Date().toISOString(),
    }));
    const w = window as unknown as MotionWindow;
    w.__moves = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const first = (frames as Keyframe[])[0];
      w.__moves.push({ el: this.getAttribute("class") ?? this.id, from: String(first?.transform ?? "") });
      return animate.call(this, frames, options);
    };
  });
  await mockNetworkMapApi(page);
  await mockGtfsGeoNearbyStops(page, STOPS);
  await page.route(/\/api\/stops\/\d+$/, (route) => route.fulfill({ json: STOPS[0] }));
  await page.route("**/api/stops/*/monitoring", (route) =>
    route.fulfill({ json: { arrivals: [], alerts: [] } }));
  await routeArrivalsPollBatchStatic(page, {
    "200535": { arrivals: [], alerts: [] },
    "200536": { arrivals: [], alerts: [] },
  });
  await page.goto("/");
  await expect(page.locator(".arrivals-stop-list .stop-card")).toHaveCount(2);
}

const pageMoves = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as MotionWindow).__moves
      .filter((m) => /sheet__inner|arrivals-panel-body/.test(m.el))
      .map((m) => m.from));

test("a page comes in from the right and Back brings the last one from the left", async ({ page }) => {
  await openHome(page);
  expect(await pageMoves(page)).toEqual([]);

  await page.locator(".stop-card__title-link").first().click();
  await expect(page).toHaveURL(/\/stop\/200535/);
  expect(await pageMoves(page)).toEqual(["translate(28px, 0px)"]);

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator(".arrivals-stop-list .stop-card")).toHaveCount(2);
  expect(await pageMoves(page)).toEqual(["translate(28px, 0px)", "translate(-28px, 0px)"]);

  // Nothing may stay transformed: menus inside the sheet are fixed to the window.
  await expect
    .poll(() => page.locator(".arrivals-panel-body").evaluate((el) => getComputedStyle(el).transform))
    .toBe("none");
});

test("reduced motion: pages, panels and presses do not move", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  await page.locator(".stop-card__title-link").first().click();
  await expect(page).toHaveURL(/\/stop\/200535/);
  await page.locator(".save-stop-btn").click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  const panel = await openLayersPanel(page);
  expect(await panel.evaluate((el) => el.getAnimations().length)).toBe(0);
  await panel.getByRole("button", { name: "Close layers" }).click();
  expect(await page.locator(".layers-panel").count()).toBe(0);
  expect(await page.evaluate(() => (window as unknown as MotionWindow).__moves)).toEqual([]);
});

test("the lines card can be reopened while it is still closing", async ({ page }) => {
  await openHome(page);
  const panel = await openLayersPanel(page);
  await panel.getByRole("button", { name: "Close layers" }).click();
  await page.locator("#layers-toggle").click();
  await page.waitForTimeout(300);
  await expect(panel).toBeVisible();
  await expect(panel).not.toHaveAttribute("data-closing");
  await panel.getByRole("button", { name: "Close layers" }).click();
  await expect(page.locator(".layers-panel, .layers-panel-backdrop")).toHaveCount(0);
});

test("pressing the swap button does not move it off its spot", async ({ page }) => {
  await openHome(page);
  await page.goto("/plan");
  const swap = page.getByRole("button", { name: "Swap start and destination" });
  await expect(swap).toBeVisible();
  await page.waitForTimeout(400);
  const middle = async () => {
    const box = (await swap.boundingBox())!;
    return box.y + box.height / 2;
  };
  const before = await middle();
  await swap.hover();
  await page.mouse.down();
  await page.waitForTimeout(100);
  const pressed = await middle();
  await page.mouse.up();
  expect(Math.abs(pressed - before)).toBeLessThan(1);
});
