import { test, expect } from "@playwright/test";
import { MOCK_NETWORK_MAP } from "./network-map-fixtures";

test("network map loads shapes, legend sheet, and mocked buses", async ({
  page,
}) => {
  await page.route("**/api/network/map", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(MOCK_NETWORK_MAP),
    }),
  );

  const mockVehicles = {
    asOf: new Date().toISOString(),
    fetchedAt: new Date().toISOString(),
    source: "fixture",
    routes: ["SIM3C"],
    vehicles: [
      {
        route: "SIM3C",
        direction: "Midtown",
        lat: 40.612,
        lon: -74.074,
        bearing: 45,
        occupancy: null,
        id: "bus-1",
      },
      {
        route: "SIM33C",
        direction: "Midtown",
        lat: 40.615,
        lon: -74.08,
        bearing: null,
        occupancy: null,
        id: "bus-2",
      },
    ],
  };

  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(mockVehicles),
    }),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/map");
  await page.waitForSelector(".network-map-host");
  await expect(page.locator("a.nav-pill[href='/map']")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    page.getByRole("button", { name: "Center map on your location" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Expand panel" }).click();
  const toggle = page.locator(".map-line-toggle").first();
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
});
