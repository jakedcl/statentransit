import { test, expect } from "@playwright/test";

test("trip planner shows mocked address and stop suggestions", async ({
  page,
}) => {
  await page.route("**/api/geocode/stops*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            stopId: "404942",
            name: "E 23 St / Broadway",
            lat: 40.74,
            lon: -73.99,
          },
        ],
      }),
    });
  });
  await page.route("**/api/geocode?*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            label: "33 SOUTH STREET, Staten Island, NY, USA",
            lat: 40.63367,
            lon: -74.1156,
          },
        ],
      }),
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/plan");
  await page.locator("#trip-end").click();
  await page.locator("#trip-end").fill("33 s");
  await expect(page.locator(".trip-suggestions")).toBeVisible({
    timeout: 5000,
  });
  await expect(page.getByRole("button", { name: /SOUTH STREET/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /E 23 St/i })).toBeVisible();
});