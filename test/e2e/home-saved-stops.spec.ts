import { test, expect } from "@playwright/test";
import { mockGtfsGeoNearbyStops } from "./helpers/mock-network-map-api";

test("saved stops render under Where to? and open the stop", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
    );
    localStorage.setItem(
      "st.savedStops",
      JSON.stringify([
        { stopId: "200535", name: "Victory Blvd/Mountainview Av" },
        { stopId: "404197", name: "Broadway/E 13 St" },
      ]),
    );
  });
  await mockGtfsGeoNearbyStops(page, []);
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

await page.route("**/api/stops/monitoring?*", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { asOf: new Date().toISOString(), vehicles: [], routes: [] } }),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const saved = page.getByRole("region", { name: "Saved stops" });
  await expect(saved).toBeVisible();
  await expect(saved.getByRole("link")).toHaveCount(2);
  await expect(saved.getByRole("link", { name: /Broadway\s*\/\s*E 13 St/ })).toBeVisible();

  await saved.getByRole("link", { name: /Victory Blvd/ }).click();
  await expect(page).toHaveURL(/\/stop\/200535$/);
});
