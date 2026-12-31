import { expect, test } from "@playwright/test";
import {
  ELTINGVILLE,
  MIDTOWN,
  mockPlannerTrip,
  openPlannerTrip,
} from "./helpers/mock-planner";

test("a shared plan link reloads the same trip and never puts GPS in the URL", async ({
  page,
}) => {
  await mockPlannerTrip(page);
  await openPlannerTrip(page);
  await expect(page.locator("article.plan-result").first()).toBeVisible();

  await expect(page).toHaveURL(/\/plan\?/);
  const planned = new URL(page.url());
  expect(planned.searchParams.get("from")).toBe("me");
  expect(planned.searchParams.get("to")).toContain(String(MIDTOWN.lat));
  expect(planned.searchParams.get("to")).toContain(MIDTOWN.label);
  expect(planned.href).not.toContain(String(ELTINGVILLE.lat));
  expect(planned.href).not.toContain(String(ELTINGVILLE.lon));
  const trip = planned.searchParams.get("trip");
  expect(trip).toBeTruthy();

  const second = page.locator("article.plan-result").nth(1);
  await second.getByRole("button").click();
  await expect(page).toHaveURL(/trip=/);
  await expect(page).toHaveURL(/trip=SIM1/);
  const chosen = new URL(page.url()).searchParams.get("trip");
  expect(chosen).toBeTruthy();
  expect(chosen).not.toBe(trip);

  await page.reload();
  await expect(page.getByLabel("To", { exact: true })).toHaveValue(MIDTOWN.label);
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`trip=${encodeURIComponent(chosen!)}`));
  const selected = page.locator('article.plan-result [aria-expanded="true"]');
  await expect(selected).toHaveCount(1);

  await page.goto(
    `/plan?from=me&to=${MIDTOWN.lat},${MIDTOWN.lon},${encodeURIComponent(MIDTOWN.label)}&trip=${encodeURIComponent(chosen!)}`,
  );
  await expect(page.getByLabel("From", { exact: true })).not.toHaveValue("");
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await expect(page).not.toHaveURL(new RegExp(String(ELTINGVILLE.lat)));
});

test("header Back from a shared link goes home after the plan URL is edited", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPlannerTrip(page);
  await page.goto(
    `/plan?from=${ELTINGVILLE.lat},${ELTINGVILLE.lon},${encodeURIComponent(ELTINGVILLE.label)}&to=${MIDTOWN.lat},${MIDTOWN.lon},${encodeURIComponent(MIDTOWN.label)}`,
  );
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await page.locator("article.plan-result").nth(1).getByRole("button").click();
  await page.locator(".sheet__back").click();
  await expect(page).toHaveURL(/\/$/);
});

test("bad plan query values are ignored", async ({ page }) => {
  await mockPlannerTrip(page);
  await page.goto("/plan?from=nope&to=1,2,Nowhere&trip=");
  await page.getByLabel("From", { exact: true }).waitFor();
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("");
  await expect(page.locator("article.plan-result")).toHaveCount(0);
});
