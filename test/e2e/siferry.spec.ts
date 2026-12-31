import { expect, test } from "@playwright/test";
import { mockNetworkMapApi, routeArrivalsPollBatchStatic } from "./helpers/mock-network-map-api";
import { openLayersPanel } from "./helpers/layers-panel";
import { waitForMapSettled } from "./helpers/network-map-ready";
import { jumpToWithMapPadding } from "./helpers/map-viewport-padding";
import {
  SIFERRY_ST_GEORGE,
  SIFERRY_WHITEHALL,
  expectCameraClose,
  expectCameraRestored,
  ferryLayerIsVisible,
  hidePointUnderSheet,
  mockFerryApis,
  mockFerryGeo,
  openHomeAt,
  pointIsComfortablyVisible,
  readCamera,
  tapFerryAt,
  waitForFerryLayers,
} from "./helpers/ferry";

const ST_GEORGE_AT = { lat: SIFERRY_ST_GEORGE.latitude, lon: SIFERRY_ST_GEORGE.longitude };

test.describe("Staten Island Ferry", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
    await mockFerryGeo(page);
    await mockFerryApis(page);
    await routeArrivalsPollBatchStatic(page, {
      "202140": {
        stopCode: "202140",
        fetchedAt: new Date().toISOString(),
        arrivals: [
          {
            lineRef: "MTA NYCT_SIM1",
            routeShortName: "SIM1",
            destinationName: "SOUTH FERRY",
            expectedArrivalTime: new Date(Date.now() + 8 * 60_000).toISOString(),
            aimedArrivalTime: null,
            minutesAway: 8,
            distanceFromStopMeters: 400,
            numberOfStopsAway: 2,
            proximityText: null,
            occupancy: null,
            trackingState: "live",
            vehicleRecordedAtTime: new Date().toISOString(),
            vehicleRef: "SIM1-1",
            schedulePunctuality: null,
            scheduleDeltaMinutes: null,
            observationAgeSeconds: 10,
          },
        ],
        alerts: [],
      },
    });
  });

  test("geolocation at St. George shows the SI Ferry row", async ({ page }) => {
    await openHomeAt(page, SIFERRY_ST_GEORGE);
    const ferry = page.getByRole("region", { name: "Nearby SI Ferry" });
    await expect(ferry).toBeVisible({ timeout: 20_000 });
    await expect(ferry).toContainText("St. George Ferry Terminal");
    await expect(ferry).toContainText("Scheduled");
    await expect(ferry).toContainText("Free");
    await expect(page.getByRole("region", { name: "Nearby NYC Ferry" })).toHaveCount(0);
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
  });

  test("geolocation at Whitehall shows the SI Ferry row", async ({ page }) => {
    await openHomeAt(page, SIFERRY_WHITEHALL);
    const ferry = page.getByRole("region", { name: "Nearby SI Ferry" });
    await expect(ferry).toBeVisible({ timeout: 20_000 });
    await expect(ferry).toContainText("Whitehall Ferry Terminal");
    await expect(ferry).toContainText("Scheduled");
    await expect(ferry).toContainText("Free");
  });

  test("the terminal card lists scheduled boats both ways", async ({ page }) => {
    await page.goto("/stop/sif:stgeorge");
    await expect(page.getByRole("heading", { name: "St. George Ferry Terminal" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Scheduled · Free", { exact: true })).toBeVisible();
    await expect(page.getByText("About 25 min crossing")).toBeVisible();
    await expect(page.getByRole("heading", { name: "To Whitehall" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "To St. George" })).toBeVisible();
  });

  test("tapping a terminal shows departures in both directions", async ({ page }) => {
    await page.goto("/");
    await waitForFerryLayers(page);
    await jumpToWithMapPadding(page, ST_GEORGE_AT, 15);
    await waitForMapSettled(page);
    await tapFerryAt(page, ST_GEORGE_AT.lat, ST_GEORGE_AT.lon);
    await expect(page.getByRole("heading", { name: "St. George Ferry Terminal" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Scheduled · Free", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "To Whitehall" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "To St. George" })).toBeVisible();
  });

  test("tapping a visible terminal keeps the camera, and closing restores it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForFerryLayers(page);
    await jumpToWithMapPadding(page, ST_GEORGE_AT, 15);
    await waitForMapSettled(page);
    await expect.poll(() => pointIsComfortablyVisible(page, ST_GEORGE_AT)).toBe(true);
    const before = await readCamera(page, ST_GEORGE_AT);

    await tapFerryAt(page, ST_GEORGE_AT.lat, ST_GEORGE_AT.lon);
    await expect(page).toHaveURL(/\/stop\/sif(?::|%3A)stgeorge/);
    await expect(page.getByRole("heading", { name: "St. George Ferry Terminal" })).toBeVisible({
      timeout: 15_000,
    });
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page, ST_GEORGE_AT), before);

    await page.locator(".sheet__back").click();
    await expect(page).toHaveURL(/\/$/);
    await expectCameraRestored(page, ST_GEORGE_AT, before);
  });

  test("tapping a terminal under the sheet pans, and closing restores the camera", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForFerryLayers(page);
    await hidePointUnderSheet(page, ST_GEORGE_AT);
    await waitForMapSettled(page);
    await expect.poll(() => pointIsComfortablyVisible(page, ST_GEORGE_AT)).toBe(false);
    const before = await readCamera(page, ST_GEORGE_AT);

    await tapFerryAt(page, ST_GEORGE_AT.lat, ST_GEORGE_AT.lon);
    await expect(page).toHaveURL(/\/stop\/sif(?::|%3A)stgeorge/);
    await expect(page.getByRole("heading", { name: "St. George Ferry Terminal" })).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(async () => {
        const opened = await readCamera(page, ST_GEORGE_AT);
        return (
          Math.abs(opened.lat - before.lat) > 0.0004 || Math.abs(opened.lon - before.lon) > 0.0004
        );
      })
      .toBe(true);
    await expect.poll(() => pointIsComfortablyVisible(page, ST_GEORGE_AT)).toBe(true);

    await page.locator(".sheet__back").click();
    await expect(page).toHaveURL(/\/$/);
    await expectCameraRestored(page, ST_GEORGE_AT, before);
  });

  test("a boat on the water moves, opens its estimate, and follows the layer toggle", async ({
    page,
  }) => {
    await page.route("**/api/schedule/departures*", (route) => {
      const stopId = new URL(route.request().url()).searchParams.get("stopId") ?? "sif:stgeorge";
      if (!stopId.startsWith("sif:")) {
        return route.fallback();
      }
      const dest = stopId === "sif:stgeorge" ? "sif:whitehall" : "sif:stgeorge";
      const left = Date.now() - 10 * 60_000;
      return route.fulfill({
        json: {
          agencyId: "nyc-dot-siferry",
          mode: "ferry",
          routeId: "SIF",
          timezone: "America/New_York",
          asOf: new Date().toISOString(),
          scheduleBuiltAt: "2026-12-30T18:33:54.730Z",
          stopId,
          stopName:
            stopId === "sif:stgeorge" ? "St. George Ferry Terminal" : "Whitehall Ferry Terminal",
          destinationStopId: dest,
          destinationName:
            dest === "sif:whitehall" ? "Whitehall Ferry Terminal" : "St. George Ferry Terminal",
          departures: [
            {
              tripId: `${stopId}-underway`,
              stopId,
              destinationStopId: dest,
              departureTime: new Date(left).toISOString(),
              arrivalTime: new Date(left + 25 * 60_000).toISOString(),
              serviceId: "weekday",
              serviceDate: "2026-12-30",
            },
          ],
        },
      });
    });
    await page.goto("/");
    await waitForFerryLayers(page);
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-ferry-boats", "2");
    await jumpToWithMapPadding(page, { lat: 40.672, lon: -74.045 }, 13);
    await waitForMapSettled(page);

    const boat = page.getByRole("button", { name: /^Ferry to Whitehall\. Left/ });
    const before = await boat.boundingBox();
    await expect
      .poll(async () => {
        const next = await boat.boundingBox();
        return Math.hypot(next!.x - before!.x, next!.y - before!.y);
      })
      .toBeGreaterThan(0.5);

    await boat.locator(".ferry-boat__hit").click();
    await expect(page.getByText("Estimated from the schedule, not GPS")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    const panel = await openLayersPanel(page);
    await panel.getByRole("switch", { name: "Show SI Ferry" }).click();
    await expect(page.locator(".ferry-boat")).toHaveCount(0);
    await expect(page.getByText("Estimated from the schedule, not GPS")).toHaveCount(0);
  });

  test("the layer toggle hides the SI Ferry line", async ({ page }) => {
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await waitForFerryLayers(page);
    await expect.poll(() => ferryLayerIsVisible(page, "siferry-route-line")).toBe(true);
    await expect.poll(() => ferryLayerIsVisible(page, "siferry-terminal-circles")).toBe(true);
    const panel = await openLayersPanel(page);
    const toggle = panel.getByRole("switch", { name: "Show SI Ferry" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(host).toHaveAttribute("data-ferry-layer", "off");
    await expect.poll(() => ferryLayerIsVisible(page, "siferry-route-line")).toBe(false);
    await expect.poll(() => ferryLayerIsVisible(page, "siferry-terminal-circles")).toBe(false);
    await expect(host).toHaveAttribute("data-nyc-ferry-layer", "off");
  });

  test("buses still load when the ferry endpoint 500s", async ({ page }) => {
    await mockFerryApis(page, { siferryStatus: 500, nycferryStatus: 500 });
    await openHomeAt(page, SIFERRY_ST_GEORGE);
    await expect(page.getByRole("heading", { name: "Nearby stops" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Nearby SI Ferry" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Nearby NYC Ferry" })).toHaveCount(0);
    await expect(page.getByText("Couldn’t load arrivals.")).toHaveCount(0);
  });
});
