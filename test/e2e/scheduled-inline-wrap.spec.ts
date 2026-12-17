import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI = { lat: 40.6149, lon: -74.1345 };
const DEST = "PORT RICHMOND via WATCHOGUE";

test.describe("scheduled inline wrap (mobile)", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("wraps full destination and scheduled times", async ({ page }) => {
    await page.addInitScript((loc) => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ ...loc, at: new Date().toISOString(), source: "gps" }),
      );
    }, SI);
    await mockNetworkMapApi(page);
    await mockGtfsGeoNearbyStops(
      page,
      [{ stopId: "200535", name: "Test Stop", lat: SI.lat, lon: SI.lon }],
      "to_city",
      { "200535": "SIM3C" },
    );
    const iso = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    await page.route("**/api/stops/monitoring?*", (route) =>
      route.fulfill({
        json: {
          "200535": {
            arrivals: [
              {
                lineRef: "MTA NYCT_SIM3C",
                routeShortName: "SIM3C",
                directionId: 0,
                destinationName: DEST,
                expectedArrivalTime: null,
                aimedArrivalTime: iso(26),
                minutesAway: 26 * 60,
                trackingState: "scheduled",
                vehicleRef: "a",
                tripId: "a",
              },
              {
                lineRef: "MTA NYCT_SIM3C",
                routeShortName: "SIM3C",
                directionId: 0,
                destinationName: DEST,
                expectedArrivalTime: null,
                aimedArrivalTime: iso(27),
                minutesAway: 27 * 60,
                trackingState: "scheduled",
                vehicleRef: "b",
                tripId: "b",
              },
            ],
            alerts: [],
          },
        },
      }),
    );
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({ json: { vehicles: [], routes: [] } }),
    );
    await page.goto("/");
    const dest = page.locator(".stop-card--arrivals .stop-route-group__dest").first();
    await expect(dest).toBeVisible({ timeout: 15_000 });
    await expect(dest).toContainText(/Watchogue/i);

    const scheduled = page.locator(".stop-card--arrivals .arrival-scheduled").first();
    await expect(scheduled).toBeVisible();
    const box = await scheduled.boundingBox();
    expect(box).not.toBeNull();
    const overflow = await scheduled.evaluate((el) => {
      const times = el.querySelector(".arrival-scheduled__times");
      if (!times) return { scrollW: 0, clientW: 0 };
      return { scrollW: times.scrollWidth, clientW: times.clientWidth };
    });
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW + 2);
    const text = (await scheduled.innerText()).replace(/\u00a0/g, " ");
    expect(text).toMatch(/^Scheduled /);
    expect(text).toContain(",");
    expect(text).not.toMatch(/^Scheduled\s*,/);
  });

});

test.describe("scheduled inline wrap (desktop)", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("shows full scheduled line without ellipsis clip", async ({ page }) => {
    await page.addInitScript((loc) => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ ...loc, at: new Date().toISOString(), source: "gps" }),
      );
    }, SI);
    await mockNetworkMapApi(page);
    await mockGtfsGeoNearbyStops(
      page,
      [{ stopId: "200535", name: "Test Stop", lat: SI.lat, lon: SI.lon }],
      "to_city",
      { "200535": "SIM3C" },
    );
    const iso = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    await page.route("**/api/stops/monitoring?*", (route) =>
      route.fulfill({
        json: {
          "200535": {
            arrivals: [
              {
                lineRef: "MTA NYCT_SIM3C",
                routeShortName: "SIM3C",
                directionId: 0,
                destinationName: DEST,
                expectedArrivalTime: null,
                aimedArrivalTime: iso(30),
                minutesAway: 30 * 60,
                trackingState: "scheduled",
                vehicleRef: "a",
                tripId: "a",
              },
              {
                lineRef: "MTA NYCT_SIM3C",
                routeShortName: "SIM3C",
                directionId: 0,
                destinationName: DEST,
                expectedArrivalTime: null,
                aimedArrivalTime: iso(31),
                minutesAway: 31 * 60,
                trackingState: "scheduled",
                vehicleRef: "b",
                tripId: "b",
              },
            ],
            alerts: [],
          },
        },
      }),
    );
    await page.goto("/");
    const scheduled = page.locator(".stop-card--arrivals .arrival-scheduled").first();
    await expect(scheduled).toBeVisible({ timeout: 15_000 });
    const text = (await scheduled.innerText()).replace(/\u00a0/g, " ");
    expect(text).not.toContain("Tor");
    expect(text).toMatch(/AM|PM/);
  });
});