import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops } from "./helpers/mock-network-map-api";

// Mocked API payloads: checks the display when no stop is within the normal near range.
test("Arrivals lists the nearest stops with distance when beyond the near range", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.userLocation", JSON.stringify({
      lat: 40.6437, lon: -74.0735, at: new Date().toISOString(),
    }));
  });
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  await mockGtfsGeoNearbyStops(page, [
    { stopId: "200535", name: "Victory Blvd / Stop A", lat: 40.63, lon: -74.09 },
    { stopId: "200536", name: "Victory Blvd / Stop B", lat: 40.62, lon: -74.1 },
  ]);
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    await page.route("**/api/live/board?*", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        vehicles: [],
        vehiclesFetchedAt: new Date().toISOString(),
        feedStatus: "ok",
        monitoring: {},
        activeRoutes: [],
      },
    }),
  );

await page.route("**/api/stops/monitoring?*", (route) => route.fulfill({
    json: { "200535": { arrivals: [], alerts: [] }, "200536": { arrivals: [], alerts: [] } },
  }));

  await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/gtfs/geo")),
    page.goto("/"),
  ]);
  await expect(page.locator(".arrivals-far-note")).toContainText("No SIM stops within 0.75 mi.");
  await expect(page.locator(".arrivals-far-note")).toContainText(/Nearest stops?:/);
  const cards = page.locator(".arrivals-stop-list .stop-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.first().locator(".stop-card__meta")).toContainText(/1\.3 mi/);
});
