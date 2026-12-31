import { expect, test } from "@playwright/test";
import { mockPlannerTrip, openPlannerTrip } from "./helpers/mock-planner";
import { openInApp, pickDirection } from "./helpers/filters";

test("plan greys other routes and only draws approaching buses", async ({ page }) => {
  await mockPlannerTrip(page, {
    vehicles: [
      {
        routeShortName: "SIM4",
        directionId: 0,
        lat: 40.55,
        lon: -74.18,
        bearing: null,
        vehicleRef: "good",
        nextStopId: "202097",
        trackingState: "live",
      },
      {
        routeShortName: "SIM4",
        directionId: 0,
        lat: 40.7,
        lon: -74.01,
        bearing: null,
        vehicleRef: "passed",
        nextStopId: "401851",
        trackingState: "live",
      },
    ],
  });

  await page.goto("/");
  await pickDirection(page, "To Manhattan");
  await openInApp(page, "/plan");
  await openPlannerTrip(page);
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-trip-route", "SIM4");
  await expect(page.getByTestId("map-filter-bar")).toBeHidden();

  await expect.poll(() => page.locator(".bus-marker").count(), { timeout: 15_000 }).toBe(1);
  await expect.poll(async () => {
    const max = await page.locator(".network-map-host").getAttribute("data-trip-ride-max-seg-m");
    return max ? Number(max) : null;
  }, { timeout: 15_000 }).toBeLessThanOrEqual(1500);
});

test("tap card padding selects another option", async ({ page }) => {
  await mockPlannerTrip(page);
  await openPlannerTrip(page);
  const second = page.locator("article.plan-result").nth(1).getByRole("button");
  const box = await second.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box!.x + 8, box!.y + 8);
  await expect(second).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-trip-route", "SIM1");
});
