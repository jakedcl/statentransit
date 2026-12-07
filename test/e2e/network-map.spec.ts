import { test, expect } from "@playwright/test";
import { MOCK_NETWORK_MAP } from "./network-map-fixtures";
import { mockNetworkMapLinesOnly } from "./helpers/mock-network-map-api";

test("network map loads shapes, legend sheet, and mocked buses", async ({
  page,
}) => {
  let releaseMap!: () => void;
  const vehiclesRequested = new Promise<void>((resolve) => { releaseMap = resolve; });
  await mockNetworkMapLinesOnly(page);
  await page.route("**/api/network/map", async (route) => {
    await vehiclesRequested;
    await route.fulfill({ json: MOCK_NETWORK_MAP });
  });

  const mockVehicles = {
    asOf: new Date().toISOString(),
    fetchedAt: new Date().toISOString(),
    source: "fixture",
    routes: ["SIM3C"],
    vehicles: [
      {
        route: "SIM3C",
        lineRef: "MTA NYCT_SIM3C",
        directionId: 0,
        direction: "Midtown",
        lat: 40.612,
        lon: -74.074,
        bearing: 45,
        occupancy: null,
        id: "bus-1",
      },
      {
        route: "SIM33C",
        lineRef: "MTA NYCT_SIM33C",
        directionId: 0,
        direction: "Midtown",
        lat: 40.615,
        lon: -74.08,
        bearing: null,
        occupancy: null,
        id: "bus-2",
      },
    ],
  };

  await page.route("**/api/vehicles", async (route) => {
    await route.fulfill({ json: mockVehicles });
    releaseMap();
  });

  await page.setViewportSize({ width: 390, height: 844 });
  const started = Date.now();
  const vehicleResponse = page.waitForResponse((response) => response.url().endsWith("/api/vehicles"));
  await page.goto("/map");
  await vehicleResponse;
  expect(Date.now() - started).toBeLessThan(3000);
  await expect(page.locator(".map-sheet")).toContainText(/Updated \d+s ago/);
  const map = page.locator(".network-map-host");
  await expect(map).toHaveAttribute("data-map-lat", /^40\.5/);
  await expect.poll(async () => Number(await map.getAttribute("data-map-zoom"))).toBeGreaterThan(8);
  const centerLat = Number(await map.getAttribute("data-map-lat"));
  const centerLon = Number(await map.getAttribute("data-map-lon"));
  expect(Math.abs(centerLat - 40.575)).toBeLessThan(0.15);
  expect(Math.abs(centerLon - -74.155)).toBeLessThan(0.15);
  await expect(map).toHaveAttribute("data-map-lines", "maplibre");
  await expect(map.locator(".maplibregl-canvas")).toBeVisible();
  await expect(page.locator("a.nav-pill[href='/map']")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    page.getByRole("button", { name: "Center map on your location" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Expand panel" }).click();
  const chip = page.locator(".map-legend-route").first();
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(map).toHaveAttribute("data-selected-route", /^SIM/);
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await expect(map).toHaveAttribute("data-selected-route", "");
});


test("the map reports bus feed errors after two failures and recovers when focused", async ({ page }) => {
  const { mockNetworkMapApi } = await import("./helpers/mock-network-map-api");
  await mockNetworkMapApi(page, JSON.stringify(MOCK_NETWORK_MAP));
  let requests = 0;
  await page.route("**/api/vehicles", (route) => {
    requests++;
    return route.fulfill({
      json: requests < 3
        ? { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" }
        : { vehicles: [] },
    });
  });

  await page.goto("/map");
  const sheet = page.locator(".map-sheet");
  await expect(sheet).toBeVisible();
  await expect.poll(() => requests).toBe(1);
  await expect(sheet).not.toContainText("Couldn’t load buses.");
  await expect(sheet).not.toContainText("Loading buses");

  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(sheet).toContainText("Couldn’t load buses.");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(sheet).toContainText(/Updated \d+s ago/);
});


test("network map opens at zoom 13 on an in-area saved location", async ({ page }) => {
  const saved = { lat: 40.6087, lon: -74.153, at: "2026-12-02T22:00:00Z" };
  await page.addInitScript((location) => {
    localStorage.setItem("statentransit.userLocation", JSON.stringify(location));
  }, saved);
  const { mockNetworkMapApi } = await import("./helpers/mock-network-map-api");
  await mockNetworkMapApi(page, JSON.stringify(MOCK_NETWORK_MAP));
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
  await page.goto("/map");
  const map = page.locator(".network-map-host");
  await expect(map).toHaveAttribute("data-map-zoom", "13", { timeout: 25_000 });
  await expect(map.locator(".network-user-location")).toBeVisible();
  expect(Number(await map.getAttribute("data-map-lat"))).toBeCloseTo(saved.lat, 3);
  expect(Number(await map.getAttribute("data-map-lon"))).toBeCloseTo(saved.lon, 3);
});
