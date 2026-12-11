import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI_HOME = { lat: 40.6149, lon: -74.1345 };

async function mapCenter(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as HTMLElement & {
      __maplibreMap?: import("maplibre-gl").Map;
    };
    const c = host.__maplibreMap!.getCenter();
    return { lat: c.lat, lon: c.lng };
  });
}

test.describe("map stays where you panned it", () => {
  test.use({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    geolocation: { latitude: SI_HOME.lat, longitude: SI_HOME.lon },
    permissions: ["geolocation"],
  });

  test("GPS updates while you stand still do not pull the map back to you", async ({
    page,
    context,
  }) => {
    await page.addInitScript((home) => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ ...home, at: new Date().toISOString(), source: "gps" }),
      );
    }, SI_HOME);
    await mockNetworkMapApi(page);
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({ json: { asOf: new Date().toISOString(), vehicles: [], routes: [] } }),
    );
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await page.waitForTimeout(1500);

    // Pan well away from your location.
    await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      };
      host.__maplibreMap!.jumpTo({ center: [-74.0732, 40.6395], zoom: 13 });
    });
    const panned = await mapCenter(page);

    // The device reports slightly different fixes, like a real GPS does.
    for (const d of [0.0003, -0.0004, 0.0005]) {
      await context.setGeolocation({
        latitude: SI_HOME.lat + d,
        longitude: SI_HOME.lon + d,
      });
      await page.waitForTimeout(900);
    }

    const after = await mapCenter(page);
    expect(Math.abs(after.lat - panned.lat)).toBeLessThan(1e-4);
    expect(Math.abs(after.lon - panned.lon)).toBeLessThan(1e-4);
  });
});
