import { expect, test, type Page } from "@playwright/test";
import {
  mockGtfsGeoNearbyStops,
  mockNetworkMapApi,
  stubLiveBoardVehicles,
} from "./helpers/mock-network-map-api";
import { waitForMapSettled, waitForNetworkMapLines } from "./helpers/network-map-ready";
import { jumpToWithMapPadding, waitE2eMapPaddingReady } from "./helpers/map-viewport-padding";
import { tapMapStop } from "./map-stop-tap";

type MapHost = HTMLElement & {
  __maplibreMap?: import("maplibre-gl").Map;
};

const HOME = { lat: 40.6149, lon: -74.1345 };
const BUS = { lat: 40.6162, lon: -74.1328 };
const STOP = { id: "203164", lat: 40.6146, lon: -74.1335 };

const vehicle = {
  id: "bus-stable-1",
  route: "SIM3C",
  lineRef: "MTA NYCT_SIM3C",
  directionId: 0,
  direction: "Midtown",
  lat: BUS.lat,
  lon: BUS.lon,
  bearing: 20,
  occupancy: null,
};

async function readCamera(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as MapHost & {
      dataset: DOMStringMap;
    };
    const map = host.__maplibreMap!;
    const c = map.getCenter();
    return {
      lat: c.lat,
      lon: c.lng,
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      anim: Number(host.dataset.cameraAnim ?? "0"),
    };
  });
}

function expectCameraClose(
  actual: { lat: number; lon: number; zoom: number; bearing: number },
  expected: { lat: number; lon: number; zoom: number; bearing: number },
) {
  expect(Math.abs(actual.lat - expected.lat)).toBeLessThan(0.0004);
  expect(Math.abs(actual.lon - expected.lon)).toBeLessThan(0.0004);
  expect(Math.abs(actual.zoom - expected.zoom)).toBeLessThan(0.08);
  expect(Math.abs(actual.bearing - expected.bearing)).toBeLessThan(1);
}

async function openHome(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().clearPermissions();
  await page.addInitScript((home) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...home, at: new Date().toISOString(), source: "gps" }),
    );
  }, HOME);
  await mockNetworkMapApi(page);
  await stubLiveBoardVehicles(page, { vehicles: [vehicle] });
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({
      json: {
        lineRef: "MTA NYCT_SIM3C",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        alerts: [],
        vehicles: [
          {
            vehicleRef: vehicle.id,
            routeShortName: "SIM3C",
            destinationName: "MIDTOWN",
            lat: BUS.lat,
            lon: BUS.lon,
            bearing: 20,
            directionId: 0,
            trackingState: "live",
          },
        ],
      },
    }),
  );
  await page.route("**/api/routes/*/layout", (route) =>
    route.fulfill({
      json: {
        route: "SIM3C",
        directions: [
          {
            directionId: 0,
            directionLabel: "To Manhattan",
            stops: [
              {
                stopId: STOP.id,
                name: "Victory Blvd / Mountainview Av",
                lat: STOP.lat,
                lon: STOP.lon,
                dropOffOnly: false,
              },
            ],
          },
        ],
      },
    }),
  );
  await page.goto("/");
  await waitForNetworkMapLines(page);
  await waitE2eMapPaddingReady(page);
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/);
  await waitForMapSettled(page);
}

test.describe("camera stays stable across open and close", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("tapping a visible live bus does not move the camera, and Back restores it", async ({
    page,
  }) => {
    await openHome(page);
    await jumpToWithMapPadding(page, BUS, 15);
    await waitForMapSettled(page);
    await expect(page.locator(".bus-marker").first()).toBeVisible();
    const before = await readCamera(page);

    await page.locator(".bus-marker").first().tap();
    await expect(page).toHaveURL(/\/route\/SIM3C\?bus=/);
    await waitForMapSettled(page);
    const opened = await readCamera(page);
    expectCameraClose(opened, before);
    expect(opened.anim - before.anim).toBeLessThanOrEqual(1);

    await page.locator(".sheet__back").tap();
    await expect(page).toHaveURL(/\/$/);
    await waitForMapSettled(page);
    const closed = await readCamera(page);
    expectCameraClose(closed, before);
  });

  test("opening and closing a stop keeps the previous camera", async ({ page }) => {
    await openHome(page);
    await jumpToWithMapPadding(page, STOP, 16);
    await waitForMapSettled(page);
    await page.waitForTimeout(400);
    const before = await readCamera(page);

    await tapMapStop(page, STOP.lat, STOP.lon);
    await expect(page).toHaveURL(/\/stop\//);
    await waitForMapSettled(page);
    const opened = await readCamera(page);
    expectCameraClose(opened, before);

    await page.locator(".sheet__back").tap();
    await expect(page).toHaveURL(/\/$/);
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), before);
  });

  test("browser Back from a route restores the camera from before the route opened", async ({
    page,
  }) => {
    await openHome(page);
    await jumpToWithMapPadding(page, BUS, 14);
    await waitForMapSettled(page);
    const before = await readCamera(page);

    await page.evaluate(() => {
      const a = document.createElement("a");
      a.href = "/route/SIM3C";
      a.textContent = "SIM3C";
      document.querySelector(".sheet__content")!.appendChild(a);
      a.click();
    });
    await expect(page).toHaveURL(/\/route\/SIM3C/);
    await waitForMapSettled(page);

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await waitForNetworkMapLines(page);
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), before);
  });

  test("opening a nearby stop card keeps the camera, and Back restores list scroll", async ({
    page,
  }) => {
    await openHome(page);
    await mockGtfsGeoNearbyStops(page, [
      { stopId: STOP.id, name: "Watchogue Rd / Frederick St", lat: STOP.lat, lon: STOP.lon },
    ]);
    await page.reload();
    await waitForNetworkMapLines(page);
    await waitE2eMapPaddingReady(page);
    await waitForMapSettled(page);
    await jumpToWithMapPadding(page, HOME, 14);
    await waitForMapSettled(page);
    const card = page.locator(".nearby-stops .stop-card__title-link").first();
    await expect(card).toBeVisible();
    const before = await readCamera(page);
    const scrollBefore = await page.locator("#main").evaluate((el) => el.scrollTop);

    await card.tap();
    await expect(page).toHaveURL(/\/stop\//);
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), before);

    await page.locator(".sheet__back").tap();
    await expect(page).toHaveURL(/\/$/);
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), before);
    expect(await page.locator("#main").evaluate((el) => el.scrollTop)).toBe(scrollBefore);
  });
});
