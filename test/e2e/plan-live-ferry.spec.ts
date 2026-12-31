import { expect, test } from "@playwright/test";
import { mockPlannerTrip, openPlannerTrip } from "./helpers/mock-planner";

test("the planner asks for NYC Ferry only when a landing is within reach", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/live/ferry")) calls.push(request.url());
  });

  await mockPlannerTrip(page);
  await openPlannerTrip(page);
  await page.waitForTimeout(400);
  expect(calls).toEqual([]);

  await mockPlannerTrip(page, { ferryNearby: true });
  await page.goto("/plan");
  await page.getByLabel("To", { exact: true }).fill("Midtown");
  await page.getByRole("option").first().click();
  await page.locator("article.plan-result").first().waitFor();
  await expect.poll(() => calls.length).toBeGreaterThan(0);
});
