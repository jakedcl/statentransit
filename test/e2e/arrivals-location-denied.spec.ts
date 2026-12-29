import { test, expect } from "@playwright/test";
import { mockGtfsGeoApi } from "./helpers/mock-network-map-api";

test("arrivals location denied offers location, Manhattan and place search", async ({ page, context }) => {
  await context.clearPermissions();
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
    const error = { code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError;
    navigator.geolocation.getCurrentPosition = (_ok, no) => {
      no?.(error);
    };
    navigator.geolocation.watchPosition = (_ok, no) => {
      no?.(error);
      return 0;
    };
  });
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        vehicles: [],
        routes: [],
      }),
    }),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await mockGtfsGeoApi(page);
  await page.goto("/");
  await expect(page.getByText("Find your bus.")).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    page.locator(".state-block").getByRole("button", { name: "Show buses near me" }),
  ).toBeVisible();
  const state = page.locator(".state-block");
  await expect(state.getByRole("button", { name: "I’m in Manhattan" })).toBeVisible();

  // Asking again explains why nothing happened: the browser will not prompt twice.
  await state.getByRole("button", { name: "Show buses near me" }).click();
  await expect(state).toContainText("Your browser is blocking location");
  await expect(
    page.locator(".where-to-row__tools").getByRole("button", { name: "Location options" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the map" })).toHaveCount(0);
  await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
  await expect(page.getByRole("button", { name: "Show the map" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Plan a trip, choose destination" })).toBeVisible();
  await state.getByRole("button", { name: "Search for a place" }).click();
  await expect(page.getByRole("dialog", { name: "Pick another spot" })).toBeVisible();
});