import { test, expect } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

async function mockMapDeps(
  page: import("@playwright/test").Page,
  lat: number,
  lon: number,
) {
  await page.route("**/api/stops/nearby*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        commute: lat < 40.65 ? "from_city" : "to_city",
        stops: [
          {
            stopId: "200001",
            name: "Test SIM stop",
            lat: lat + 0.002,
            lon: lon + 0.002,
            walkMinutes: 3,
            distanceMeters: 200,
            directionLabel: lat < 40.65 ? "To Staten Island" : "To Manhattan",
          },
        ],
      }),
    }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        vehicles: [
          {
            id: "bus-1",
            route: "SIM3",
            lat: lat + 0.004,
            lon: lon - 0.002,
            bearing: 45,
          },
        ],
        routes: ["SIM3"],
      }),
    }),
  );
}

for (const [name, lat, lon, file] of [
  ["Manhattan", 40.7396, -73.9897, "arrivals-strip-manhattan-390.png"],
  ["Staten Island", 40.6149, -74.1345, "arrivals-strip-si-390.png"],
] as const) {
  test(`shell map behind Arrivals renders tiles and markers (${name})`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: lat, longitude: lon });
    await page.addInitScript(
      ({ la, lo }) => {
        localStorage.setItem(
          "statentransit.userLocation",
          JSON.stringify({
            lat: la,
            lon: lo,
            at: new Date().toISOString(),
          }),
        );
      },
      { la: lat, lo: lon },
    );
    await mockMapDeps(page, lat, lon);
    await mockNetworkMapApi(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(
      page.locator(".network-map-host .maplibregl-ctrl-attrib"),
    ).toBeVisible({ timeout: 12_000 });
    await page.waitForFunction(
      () => document.querySelectorAll(".network-map-host canvas").length > 0,
      { timeout: 15_000 },
    );
    await expect(page.locator(".arrivals-map-strip")).toHaveCount(0);
    await page.screenshot({
      path: `/opt/cursor/artifacts/${file}`,
      fullPage: false,
      clip: { x: 0, y: 0, width: 390, height: 440 },
    });
  });
}