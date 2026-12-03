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
  const map = page.locator(".network-map-host");
  await expect(map).toHaveAttribute("data-map-lat", /^40\.5/);
  await expect.poll(async () => Number(await map.getAttribute("data-map-zoom"))).toBeGreaterThan(8);
  const centerLat = Number(await map.getAttribute("data-map-lat"));
  const centerLon = Number(await map.getAttribute("data-map-lon"));
  expect(Math.abs(centerLat - 40.575)).toBeLessThan(0.15);
  expect(Math.abs(centerLon - -74.155)).toBeLessThan(0.15);
  await expect(map.locator(".leaflet-overlay-pane path").first()).toBeVisible();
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


test("network map opens at zoom 13 on an in-area saved location", async ({ page }) => {
  const saved = { lat: 40.6087, lon: -74.153, at: "2026-12-02T22:00:00Z" };
  await page.addInitScript((location) => {
    localStorage.setItem("statentransit.userLocation", JSON.stringify(location));
  }, saved);
  await page.route("**/api/network/map", (route) => route.fulfill({ json: MOCK_NETWORK_MAP }));
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
  await page.goto("/map");
  const map = page.locator(".network-map-host");
  await expect(map).toHaveAttribute("data-map-zoom", "13");
  await expect(map.locator(".network-user-location")).toBeVisible();
  expect(Number(await map.getAttribute("data-map-lat"))).toBeCloseTo(saved.lat, 3);
  expect(Number(await map.getAttribute("data-map-lon"))).toBeCloseTo(saved.lon, 3);
});
