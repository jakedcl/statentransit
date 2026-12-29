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
      const card = el.closest(".stop-card")!.getBoundingClientRect();
      const times = [...el.querySelectorAll(".arrival-scheduled__time")];
      return {
        count: times.length,
        right: Math.max(...times.map((t) => t.getBoundingClientRect().right)),
        cardRight: card.right,
      };
    });
    expect(overflow.count).toBe(2);
    expect(overflow.right).toBeLessThanOrEqual(overflow.cardRight);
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

for (const [width, height] of [[375, 812], [1280, 800]]) {
  test(`next-day times and alert fit a mixed arrival card at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((loc) => {
      localStorage.setItem("statentransit.userLocation",
        JSON.stringify({ ...loc, at: new Date().toISOString(), source: "gps" }));
    }, SI);
    await mockNetworkMapApi(page);
    await mockGtfsGeoNearbyStops(page, [{ stopId: "200535", name: "Victory Blvd", ...SI }]);
    const summary = "Buses are running with delays due to heavy traffic";
    await page.route("**/api/stops/monitoring?*", (route) => route.fulfill({
      json: {
        "200535": {
          arrivals: [5, 1440, 1450].map((minutesAway, i) => ({
            routeShortName: "SIM3C", lineRef: "MTA NYCT_SIM3C", directionId: 0,
            destinationName: DEST, tripId: String(i), vehicleRef: String(i), minutesAway,
            trackingState: i ? "scheduled" : "live",
            aimedArrivalTime: new Date(Date.now() + minutesAway * 60000).toISOString(),
          })),
          alerts: [{ situationId: "a", summary, description: "", affectedLineRefs: ["SIM3C"] }],
        },
      },
    }));
    await page.goto("/");
    const card = page.locator(".stop-card--arrivals").first();
    await expect(card.locator(".arrival-row--dest-continued .arrival-scheduled__time")).toHaveCount(2);
    const fits = await card.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return [...el.querySelectorAll(".arrival-scheduled__time")].every((time) => {
        const r = time.getBoundingClientRect();
        return r.left >= box.left + parseFloat(style.paddingLeft) - 1 &&
          r.right <= box.right - parseFloat(style.paddingRight) + 1 && r.bottom <= box.bottom;
      });
    });
    expect(fits).toBe(true);
    const alert = card.locator(".alert-chip");
    await expect(alert).toContainText("1 alert");
    if (width === 375) await page.locator(".sheet__handle").click();
    await alert.click();
    await expect(page.getByText(summary, { exact: true }).first()).toBeVisible();
  });
}
