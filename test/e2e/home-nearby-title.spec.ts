import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test("home titles the nearby stop cards 'Nearby stops'", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
    );
  });
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/network/vehicles", (route) =>
    route.fulfill({
      json: { asOf: new Date().toISOString(), fetchedAt: new Date().toISOString(), source: "fixture", routes: [], vehicles: [] },
    }),
  );
  await page.route("**/api/stops/nearby*", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        commute: "to_city",
        stops: [
          { stopId: "200535", name: "Victory Blvd / Mountainview Av", lat: 40.615, lon: -74.135, walkMinutes: 3, distanceMeters: 80, directionLabel: "To Manhattan" },
        ],
      },
    }),
  );
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({ json: { "200535": { stopCode: "200535", responseTimestamp: new Date().toISOString(), fetchedAt: new Date().toISOString(), arrivals: [], alerts: [] } } }),
  );

  await page.goto("/");
  const title = page.getByRole("heading", { name: "Nearby stops", level: 2 });
  await expect(title).toBeVisible();
  const list = page.locator(".nearby-stops");
  await expect(list.locator(".stop-card")).toHaveCount(1);
  // The title sits above the first card.
  const t = (await title.boundingBox())!;
  const c = (await list.locator(".stop-card").first().boundingBox())!;
  expect(t.y + t.height).toBeLessThanOrEqual(c.y);
});

test("location off: no 'Nearby stops' title over an empty state", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Nearby stops" })).toHaveCount(0);
});
