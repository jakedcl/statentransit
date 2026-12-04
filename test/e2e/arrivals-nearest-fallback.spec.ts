import { expect, test } from "@playwright/test";

// Mocked API payloads: checks the display when no stop is within 0.5 mi.
test("Arrivals lists the nearest stops with distance when none are within 0.5 mi", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.userLocation", JSON.stringify({
      lat: 40.6437, lon: -74.0735, at: new Date().toISOString(),
    }));
  });
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
  await page.route("**/api/stops/nearby*", (route) => route.fulfill({
    json: {
      commute: "to_city",
      beyondRange: true,
      stops: [
        { stopId: "200535", name: "Victory Blvd / Stop A", lat: 40.63, lon: -74.09, walkMinutes: 26, distanceMeters: 2090, directionLabel: "To Manhattan" },
        { stopId: "200536", name: "Victory Blvd / Stop B", lat: 40.62, lon: -74.1, walkMinutes: 31, distanceMeters: 2500, directionLabel: "To Manhattan" },
      ],
    },
  }));
  await page.route("**/api/stops/monitoring?*", (route) => route.fulfill({
    json: { "200535": { arrivals: [], alerts: [] }, "200536": { arrivals: [], alerts: [] } },
  }));

  await page.goto("/");
  await expect(page.locator(".arrivals-far-note")).toHaveText("No SIM stops within 0.5 mi. Nearest stops:");
  const cards = page.locator(".arrivals-stop-list .stop-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.first().locator(".stop-card__meta")).toContainText("1.3 mi · 26 min walk");
  await expect(page.getByText("No SIM stops within 0.5 mi.", { exact: true })).toHaveCount(0);
});
