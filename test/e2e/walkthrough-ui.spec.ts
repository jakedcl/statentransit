import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const NOW = () => new Date().toISOString();

test.describe("walkthrough UI fixes", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: true } }));
    await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
    await page.route("**/api/routes/active*", (route) =>
      route.fulfill({ json: { routes: [] } }),
    );
  });

  test("stop card shows muted also-routes pills", async ({ page }) => {
    await page.route("**/api/stops/200400", (route) =>
      route.fulfill({
        json: { stopId: "200400", name: "RICHMOND AV/VICTORY BLVD", lat: 40.614, lon: -74.109 },
      }),
    );
    await page.route("**/api/stops/200400/monitoring", (route) =>
      route.fulfill({
        json: {
          responseTimestamp: NOW(),
          fetchedAt: NOW(),
          arrivals: [
            {
              routeShortName: "SIM1C",
              destinationName: "MIDTOWN",
              minutesAway: 5,
              vehicleRef: "v1",
              trackingState: "live",
            },
          ],
          alerts: [],
        },
      }),
    );

    await page.goto("/stop/200400");
    await expect(page.getByLabel("Also stops here")).toBeVisible();
    const pill = page.locator(".stop-also-routes .route-bullet-link").first();
    await expect(pill).toBeVisible();
    const alsoPill = page.locator(".stop-also-routes .route-bullet-link .route-bullet").first();
    await expect(alsoPill).toBeVisible();
    const alsoBox = await alsoPill.boundingBox();
    expect(alsoBox?.height ?? 0).toBeGreaterThanOrEqual(30);
    expect((await pill.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.screenshot({
      path: "/opt/cursor/artifacts/stop-card-also-routes-390x844.png",
      fullPage: false,
    });
  });

  test("route header and timeline you-are-here", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 40.6105, longitude: -74.1305 });

    const stops = Array.from({ length: 8 }, (_, i) => ({
      stopId: `s${i}`,
      name: `STOP ${i}`,
      lat: 40.61 + i * 0.002,
      lon: -74.13,
      dropOffOnly: false,
    }));

    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: 40.6105,
          lon: -74.1305,
          at: new Date().toISOString(),
          source: "gps",
        }),
      );
    });

    const stopIds = stops.map((s) => s.stopId);
    const geoJson = {
      stops: Object.fromEntries(
        stops.map((s) => [s.stopId, { name: s.name, lat: s.lat, lon: s.lon }]),
      ),
      routeDirectionStops: {
        SIM1: { "0": stopIds, "1": [...stopIds].reverse() },
      },
      routeDirectionBoardStops: {
        SIM1: { "0": stopIds, "1": [...stopIds].reverse() },
      },
      routeDirectionAlightStops: {
        SIM1: { "0": stopIds, "1": [...stopIds].reverse() },
      },
      routeDirectionPatterns: {},
    };
    await page.route("**/api/gtfs/geo", (route) => route.fulfill({ json: geoJson }));
    await page.route("**/data/gtfs-geo-*.json", (route) => route.fulfill({ json: geoJson }));

    await page.route("**/api/routes/SIM1/layout", (route) =>
      route.fulfill({
        json: {
          route: "SIM1",
          directions: [
            { directionId: 0, directionLabel: "To Manhattan", stops },
            { directionId: 1, directionLabel: "To Staten Island", stops: [...stops].reverse() },
          ],
        },
      }),
    );
    await page.route("**/api/routes/SIM1/vehicles", (route) =>
      route.fulfill({
        json: {
          lineRef: "MTA NYCT_SIM1",
          responseTimestamp: NOW(),
          fetchedAt: NOW(),
          alerts: [],
          vehicles: [
            {
              routeShortName: "SIM1",
              vehicleRef: "bus-1",
              directionId: 0,
              nextStopId: "s2",
              minutesAway: 3,
              trackingState: "live",
            },
          ],
        },
      }),
    );

    await page.goto("/route/SIM1");
    await expect(page.locator(".route-badge--route-header")).toBeVisible();
    const homeBtn = page.getByRole("button", { name: "Go home" });
    await expect(homeBtn).toBeVisible();
    const homeChrome = await homeBtn.evaluate((el) => {
      const s = getComputedStyle(el);
      return { borderWidth: s.borderWidth, backgroundColor: s.backgroundColor };
    });
    expect(homeChrome.borderWidth).toBe("0px");
    expect(homeChrome.backgroundColor).toMatch(/rgba?\(0,\s*0,\s*0,\s*0\)|transparent/);
    const headerPill = page.locator(".route-badge--route-header").first();
    await expect(headerPill).toBeVisible();
    const headerBox = await headerPill.boundingBox();
    expect(headerBox?.height ?? 0).toBeGreaterThanOrEqual(40);
    await expect(page.locator(".sheet-route-tools")).toContainText("1 live");
    await page.screenshot({
      path: "/opt/cursor/artifacts/route-view-header-390x844.png",
      fullPage: false,
    });

    await expect(page.getByLabel("You are here")).toBeVisible();
    await page.screenshot({
      path: "/opt/cursor/artifacts/route-timeline-you-are-here-390x844.png",
      fullPage: false,
    });
  });

  test("home returns to arrivals", async ({ page }) => {
    await page.route("**/api/stops/200400", (route) =>
      route.fulfill({
        json: { stopId: "200400", name: "Test Stop", lat: 40.61, lon: -74.13 },
      }),
    );
    await page.route("**/api/stops/200400/monitoring", (route) =>
      route.fulfill({
        json: {
          responseTimestamp: NOW(),
          fetchedAt: NOW(),
          arrivals: [],
          alerts: [],
        },
      }),
    );
    await page.goto("/stop/200400");
    await page.getByRole("button", { name: "Go home" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.locator("#where-to")).toBeVisible();
  });
});