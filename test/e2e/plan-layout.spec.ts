import { expect, test, type Page } from "@playwright/test";
import { mockPlannerTrip, openPlannerTrip } from "./helpers/mock-planner";

async function routeIsClearOfCard(page: Page) {
  const sheet = (await page.locator(".sheet").boundingBox())!;
  return page.evaluate((card) => {
    const host = document.querySelector<HTMLElement>(".network-map-host") as
      | (HTMLElement & { __maplibreMap?: import("maplibre-gl").Map })
      | null;
    if (host?.__maplibreMap?.isMoving()) return false;
    const box = host?.dataset.tripBox?.split(",").map(Number);
    if (!host || !box || box.length !== 4) return false;
    const [x0, y0, x1, y1] = box;
    const desktop = card.width < window.innerWidth;
    const hostLeft = host.getBoundingClientRect().left;
    const left = desktop && hostLeft < card.width - 2 ? card.width : 0;
    const bottom = desktop ? host.clientHeight : card.y;
    return x0 >= left && y0 >= 0 && x1 <= host.clientWidth && y1 <= bottom && y1 > y0;
  }, sheet);
}

test("desktop planner lives in the sidebar and fits each selected route on the shared map", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockPlannerTrip(page, {
    vehicles: [{
      trackingState: "live",
      routeShortName: "SIM4",
      directionId: 0,
      lat: 40.62,
      lon: -74.12,
      vehicleRef: "MTA NYCT_1234",
      nextStopId: "202097",
    }],
  });
  await page.goto("/plan");
  const map = page.locator(".network-map-host.maplibregl-map");
  await expect(map.locator("canvas.maplibregl-canvas")).toBeVisible();
  await expect(map).not.toHaveAttribute("data-trip-route", /.+/);
  const sheetBox = (await page.locator(".sheet").boundingBox())!;
  expect(Math.abs(sheetBox.width - 400)).toBeLessThanOrEqual(1);
  await expect(page.locator(".sheet .maplibregl-map")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(800);

  await openPlannerTrip(page);
  await expect(map).toHaveAttribute("data-trip-route", "SIM4");
  await expect.poll(async () => map.locator(".bus-marker").count(), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => routeIsClearOfCard(page), { timeout: 15_000 }).toBe(true);
  await page.getByRole("button", { name: /SIM1/i }).click();
  await expect(map).toHaveAttribute("data-trip-route", "SIM1");
  await expect.poll(() => routeIsClearOfCard(page), { timeout: 15_000 }).toBe(true);

  await page.setViewportSize({ width: 1280, height: 380 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(380);
});

test("plan results fit at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await mockPlannerTrip(page);
  await openPlannerTrip(page);
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
});

test("mobile planner opens full, drops to half with the trip above the sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPlannerTrip(page);
  await page.goto("/plan");
  const sheet = page.locator(".sheet");
  const map = page.locator(".network-map-host.maplibregl-map");
  await expect(sheet).toHaveAttribute("data-snap", "full");
  await expect(map).not.toHaveAttribute("data-trip-route", /.+/);
  await openPlannerTrip(page);
  await expect(map).toHaveAttribute("data-trip-route", "SIM4");
  await expect(sheet).toHaveAttribute("data-snap", "half");
  await expect.poll(() => routeIsClearOfCard(page), { timeout: 15_000 }).toBe(true);
  await page.getByRole("button", { name: /SIM1/i }).click();
  await expect(map).toHaveAttribute("data-trip-route", "SIM1");
  await expect(sheet).toHaveAttribute("data-snap", "half");
  await expect.poll(() => routeIsClearOfCard(page), { timeout: 15_000 }).toBe(true);
  await page.getByLabel("To", { exact: true }).fill("Mid");
  await expect(map).not.toHaveAttribute("data-trip-route", /.+/);
  await expect(sheet).toHaveAttribute("data-snap", "full");
});
