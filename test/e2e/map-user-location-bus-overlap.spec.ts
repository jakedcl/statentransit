import { expect, test } from "@playwright/test";
import {
  defaultLiveBoardJson,
  mockNetworkMapApi,
} from "./helpers/mock-network-map-api";

const USER = { latitude: 40.6149, longitude: -74.1345, accuracy: 20 };

test("user location dot stacks above a bus at the same coordinates", async ({
  page,
  context,
}) => {
  await context.setGeolocation(USER);
  await context.grantPermissions(["geolocation"]);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
  });
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/routes/status*", (route) =>
    route.fulfill({ json: { asOf: new Date().toISOString(), routes: ["SIM3C"] } }),
  );
  const vehicle = {
    id: "overlap-bus",
    route: "SIM3C",
    lat: USER.latitude,
    lon: USER.longitude,
    directionId: 0,
  };
  await page.route("**/api/live/board?*", (route) =>
    route.fulfill({
      json: {
        ...defaultLiveBoardJson(),
        vehicles: [vehicle],
        activeRoutes: ["SIM3C"],
      },
    }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        routes: ["SIM3C"],
        vehicles: [vehicle],
      },
    }),
  );

  await page.goto("/map");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 25_000,
  });
  await expect(page.locator(".network-map-host .bus-marker")).toHaveCount(1, {
    timeout: 15_000,
  });
  await expect(page.locator(".network-map-host .network-user-location")).toBeVisible();

  const stacking = await page.evaluate(() => {
    const user = document.querySelector(
      ".network-map-host .map-marker-user-location",
    ) as HTMLElement | null;
    const bus = document.querySelector(".network-map-host .bus-marker") as HTMLElement | null;
    if (!user || !bus) return null;
    return {
      userZ: Number.parseInt(getComputedStyle(user).zIndex, 10),
      busZ: Number.parseInt(getComputedStyle(bus).zIndex, 10),
    };
  });
  expect(stacking).not.toBeNull();
  expect(stacking!.userZ).toBeGreaterThan(stacking!.busZ);
});