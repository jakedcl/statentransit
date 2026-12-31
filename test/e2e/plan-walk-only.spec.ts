import { expect, test } from "@playwright/test";
import { ELTINGVILLE, MIDTOWN, mockPlannerTrip } from "./helpers/mock-planner";

const NEAR = {
  label: "Near Eltingville",
  lat: ELTINGVILLE.lat + 0.003,
  lon: ELTINGVILLE.lon,
};

function planUrl(
  from: { lat: number; lon: number; label: string },
  to: { lat: number; lon: number; label: string },
) {
  return `/plan?from=${from.lat},${from.lon},${encodeURIComponent(from.label)}&to=${to.lat},${to.lon},${encodeURIComponent(to.label)}`;
}

test("a short walk on Staten Island shows the walk hint", async ({ page }) => {
  await mockPlannerTrip(page);
  await page.goto(planUrl(ELTINGVILLE, NEAR));
  await expect(page.getByText(/You could walk it in about \d+ min\./)).toBeVisible();
});

test("the same place says so, and a harbor crossing has no walk hint", async ({ page }) => {
  await mockPlannerTrip(page);
  await page.goto(planUrl(ELTINGVILLE, ELTINGVILLE));
  await expect(page.getByText("You're already there")).toBeVisible();
  await expect(page.locator("article.plan-result")).toHaveCount(0);

  await page.goto(planUrl(ELTINGVILLE, MIDTOWN));
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await expect(page.getByText(/You could walk it/)).toHaveCount(0);
});
