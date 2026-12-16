import { test, expect } from "@playwright/test";
import { mockGtfsGeoApi } from "./helpers/mock-network-map-api";

test("arrivals location denied offers location, map peek and search", async ({ page, context }) => {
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
  await expect(page.getByText("Location is off.")).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    page.locator(".state-block").getByRole("button", { name: "Use my location" }),
  ).toBeVisible();
  const state = page.locator(".state-block");
  await expect(state.getByRole("link", { name: "Plan a trip", exact: true })).toBeVisible();
  await state.getByRole("link", { name: "Plan a trip", exact: true }).click();
  await expect(page).toHaveURL(/\/plan/);
  await page.goto("/");
  await expect(page.getByText("Location is off.")).toBeVisible({ timeout: 10_000 });
  await expect(
    page.locator(".where-to-row__tools").getByRole("button", { name: "Location options" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the map" })).toHaveCount(0);
  await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
  await expect(page.getByRole("button", { name: "Show the map" })).toHaveCount(0);
  await page.getByRole("button", { name: "All lines" }).click();
  await expect(page.getByRole("group", { name: "Map layers" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Plan a trip, choose destination" })).toBeVisible();
});