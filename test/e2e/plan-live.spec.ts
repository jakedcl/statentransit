import { expect, test } from "@playwright/test";
import {
  liveMonitoring,
  mockPlannerTrip,
  openPlannerTrip,
  PLANNER_CLOCK,
} from "./helpers/mock-planner";

test("live SIM times appear only when the feed says live, and canceled trips drop", async ({
  page,
}) => {
  const api: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/api/")) api.push(url);
  });
  const liveAt = new Date(PLANNER_CLOCK.getTime() + 5 * 60_000).toISOString();
  await mockPlannerTrip(page, {
    monitoring: liveMonitoring({ expectedArrivalTime: liveAt }),
  });
  await openPlannerTrip(page);
  const sim4 = page.locator(`article.plan-result:has([data-route="SIM4"])`);
  await expect(sim4.getByText("Live", { exact: true })).toBeVisible();
  expect(api.some((url) => url.includes("/api/trip/plan"))).toBe(false);
  expect(api.filter((url) => url.includes("/api/stops/monitoring")).length).toBeGreaterThan(0);

  await page.unroute("**/api/stops/monitoring?*");
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({
      json: liveMonitoring({
        expectedArrivalTime: liveAt,
        canceledTripIds: ["SIM4-0700"],
      }),
    }),
  );
  await expect(sim4.locator(".plan-result__arrive")).toContainText("7:19 AM", { timeout: 40_000 });
  await expect(sim4.locator(".plan-result__arrive")).not.toContainText("6:59 AM");
});

test("a refresh keeps the open card and does not show skeletons", async ({ page }) => {
  await mockPlannerTrip(page);
  await openPlannerTrip(page);
  const second = page.locator("article.plan-result").nth(1);
  await second.getByRole("button").click();
  await expect(second.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  const monitoring = page.waitForRequest((request) =>
    request.url().includes("/api/stops/monitoring"),
  );
  await monitoring;
  await expect(page.locator(".plan-result__hit--skeleton")).toHaveCount(0);
  await expect(second.getByRole("button")).toHaveAttribute("aria-expanded", "true");
});

test("a failed refresh keeps the cards and shows when the times are from", async ({
  page,
}) => {
  await mockPlannerTrip(page);
  await openPlannerTrip(page);
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await page.unroute("**/api/stops/monitoring?*");
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({ status: 500, json: { error: "down" } }),
  );
  await expect(page.getByText(/Times from /)).toBeVisible({ timeout: 40_000 });
  await expect(page.locator("article.plan-result").first()).toBeVisible();
});
