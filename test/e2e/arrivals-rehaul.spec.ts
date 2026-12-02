import { test, expect } from "@playwright/test";

test("where-to bar opens planner with destination focused", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await contextHelper(page);
  await page.goto("/");
  await page.waitForSelector(".where-to-bar");
  await page.locator(".where-to-bar").click();
  await expect(page).toHaveURL(/\/plan\?to=1/);
  await page.waitForSelector("#trip-end");
  await expect(page).toHaveURL(/\/plan\?to=1/);
  await expect(page.locator("#trip-end")).toBeFocused();
});

async function contextHelper(page: import("@playwright/test").Page) {
  await page.route("**/api/stops/nearby*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        commute: "to_city",
        stops: [],
      }),
    }),
  );
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6149,
        lon: -74.1345,
        at: new Date().toISOString(),
      }),
    );
  });
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "test",
        routes: [],
        vehicles: [],
      }),
    }),
  );
}