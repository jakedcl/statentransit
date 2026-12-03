import { test, expect } from "@playwright/test";

test("arrivals location denied offers search", async ({ page, context }) => {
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
  await page.goto("/");
  await expect(page.getByText("Location is off.")).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByRole("button", { name: "Search a stop" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Plan a trip, choose destination" })).toBeVisible();
});