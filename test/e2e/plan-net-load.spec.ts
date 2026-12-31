import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test("home does not fetch the planner schedule", async ({ page }) => {
  const hits: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("transit-net")) hits.push(request.url());
  });
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  expect(hits).toEqual([]);
});
