import { expect, test } from "@playwright/test";
import { mockPlannerTrip, openPlannerTrip } from "./helpers/mock-planner";

const ST_GEORGE = {
  label: "St. George Ferry Terminal",
  lat: 40.6437,
  lon: -74.0736,
};
const WALL_ST = {
  label: "Wall St",
  lat: 40.7012,
  lon: -74.0132,
};
const WILLIAMSBURG = {
  label: "South Williamsburg",
  lat: 40.708743,
  lon: -73.970224,
};

for (const viewport of [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
]) {
  test(`St. George to Wall St offers the SI Ferry on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockPlannerTrip(page, { from: ST_GEORGE, to: WALL_ST });
    await openPlannerTrip(page, "Wall St");
    const card = page.locator('article.plan-result:has([data-route="SIF"])');
    await expect(card).toBeVisible();
    await expect(card.getByRole("button")).toHaveAttribute("aria-expanded", "true");
    await expect(card).toContainText("St George Ferry Terminal");
    await expect(card).toContainText("Whitehall Terminal");
    const map = page.locator(".network-map-host");
    await expect(map).toHaveAttribute("data-trip-route", "SIF");
    await expect(map).toHaveAttribute("data-trip-ferry-line", "on");
    await expect(map).toHaveAttribute("data-trip-box", /.+/);
  });

  test(`Eltingville to Williamsburg changes from SIM to ferry on ${viewport.name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockPlannerTrip(page, { to: WILLIAMSBURG });
    await openPlannerTrip(page, "Williamsburg");
    const card = page.locator('article.plan-result[data-trip-id="SIM5+ER"]');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-route="SIM5"]').first()).toBeVisible();
    await expect(card.locator('[data-route="ER"]').first()).toBeVisible();
    await expect(card.getByRole("button")).toHaveAttribute("aria-expanded", "true");
    await expect(card).toContainText("Change: walk");
    await expect(card).toContainText("Wall St / Pier 11");
    await expect(card).toContainText("South Williamsburg");
    const map = page.locator(".network-map-host");
    await expect(map).toHaveAttribute("data-trip-route", "SIM5+ER");
    await expect(map).toHaveAttribute("data-trip-ferry-line", "on");
    await expect(map).toHaveAttribute("data-trip-box", /.+/);
  });

  test(`NYC Ferry trip leg stays drawn with Show NYC Ferry off on ${viewport.name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.addInitScript(() => {
      localStorage.setItem("statentransit.showNycFerry", "0");
    });
    await mockPlannerTrip(page, { to: WILLIAMSBURG });
    await openPlannerTrip(page, "Williamsburg");
    const map = page.locator(".network-map-host");
    await expect(map).toHaveAttribute("data-nyc-ferry-layer", "off");
    await expect(map).toHaveAttribute("data-trip-route", "SIM5+ER");
    await expect(map).toHaveAttribute("data-trip-ferry-line", "on");
  });
}
