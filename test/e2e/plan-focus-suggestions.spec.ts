import { expect, test } from "@playwright/test";
import { mockPlannerTrip, openPlannerTrip } from "./helpers/mock-planner";

test("focusing an empty field shows local places and makes no search request", async ({
  page,
}) => {
  await mockPlannerTrip(page);
  await page.goto("/plan");
  const to = page.getByLabel("To", { exact: true });
  await expect(to).toBeFocused();
  await expect(page.getByRole("option").first()).toBeVisible();

  const searches: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/api/geocode")) searches.push(url);
  });
  const from = page.getByLabel("From", { exact: true });
  await from.focus();
  await expect(from).toHaveValue("Eltingville Transit Center");
  await expect(page.locator(".plan-suggestion")).toHaveCount(0);

  await from.fill("");
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.waitForTimeout(400);
  expect(searches).toEqual([]);

  await page.getByRole("option", { name: "Times Square, Manhattan" }).click();
  await expect(from).toHaveValue("Times Square, Manhattan");
  await expect(page.locator(".plan-suggestion")).toHaveCount(0);

  await page.getByRole("button", { name: "Use my current location" }).click();
  await expect(from).toHaveValue("Eltingville Transit Center");
  await to.fill("Midtown");
  await page.getByRole("option", { name: /W 42 St/i }).click();
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await expect(page.locator(".plan-suggestion")).toHaveCount(0);
});

test("clearing recents removes them from the focus list", async ({ page }) => {
  await mockPlannerTrip(page);
  await openPlannerTrip(page);
  await page.getByLabel("To", { exact: true }).fill("");
  await page.getByLabel("To", { exact: true }).focus();
  await expect(page.getByRole("button", { name: "Clear recents" })).toBeVisible();
  await page.getByRole("button", { name: "Clear recents" }).click();
  await expect(page.getByRole("button", { name: "Clear recents" })).toHaveCount(0);
});
