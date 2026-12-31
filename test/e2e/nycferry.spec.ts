import { expect, test } from "@playwright/test";
import { mockNetworkMapApi, routeArrivalsPollBatchStatic } from "./helpers/mock-network-map-api";
import { openLayersPanel } from "./helpers/layers-panel";
import { waitForMapSettled } from "./helpers/network-map-ready";
import { jumpToWithMapPadding } from "./helpers/map-viewport-padding";
import {
  NYCFERRY_ST_GEORGE,
  expectCameraClose,
  expectCameraRestored,
  ferryLayerIsVisible,
  hidePointUnderSheet,
  mockFerryApis,
  mockFerryGeo,
  openHomeAt,
  pointIsComfortablyVisible,
  readCamera,
  showNycFerryLayer,
  tapFerryAt,
  waitForFerryLayers,
} from "./helpers/ferry";

const ST_GEORGE_AT = { lat: NYCFERRY_ST_GEORGE.latitude, lon: NYCFERRY_ST_GEORGE.longitude };
const BOAT_AT = { lat: 40.7012, lon: -74.0124 };

test.describe("NYC Ferry", () => {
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

  test("geolocation at St. George shows the NYC Ferry row", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("statentransit.showNycFerry", "1");
    });
    await openHomeAt(page, NYCFERRY_ST_GEORGE);
    const ferry = page.getByRole("region", { name: "Nearby NYC Ferry" });
    await expect(ferry).toBeVisible({ timeout: 20_000 });
    await expect(ferry).toContainText("St. George");
    await expect(ferry).toContainText("Live");
    await expect(ferry).toContainText("$5.00");
    await expect(page.getByRole("region", { name: "Nearby SI Ferry" })).toBeVisible();
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
  });

  test("the landing card shows live and scheduled departures", async ({ page }) => {
    await page.goto("/stop/nycf:137");
    await expect(page.getByRole("heading", { name: "St. George" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-nyc-ferry-layer", "on", {
      timeout: 20_000,
    });
    await expect(page.getByText("Live · $5.00", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Next boats" })).toBeVisible();
    await expect(page.getByText("Live", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Scheduled", { exact: true }).first()).toBeVisible();
    const alert = page.getByRole("button", { name: /Show service alert details/ });
    await expect(alert).toBeVisible();
    await alert.click();
    await expect(page.getByText("NYC Ferry St. George holiday schedule")).toBeVisible();
  });

  test("tapping a landing shows live and scheduled departures", async ({ page }) => {
    await page.goto("/");
    await waitForFerryLayers(page);
    await showNycFerryLayer(page);
    await jumpToWithMapPadding(page, ST_GEORGE_AT, 15);
    await waitForMapSettled(page);
    await tapFerryAt(page, ST_GEORGE_AT.lat, ST_GEORGE_AT.lon);
    await expect(page.getByRole("heading", { name: "St. George" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Live · $5.00", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Next boats" })).toBeVisible();
  });

  test("the layer toggle shows and hides NYC Ferry", async ({ page }) => {
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await waitForFerryLayers(page);
    await expect.poll(() => ferryLayerIsVisible(page, "nycferry-route-line")).toBe(false);
    const panel = await openLayersPanel(page);
    const tracks = await panel.locator(".ui-switch__track").evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().right),
    );
    expect(tracks.length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...tracks) - Math.min(...tracks)).toBeLessThanOrEqual(1);
    const toggle = panel.getByRole("switch", { name: "Show NYC Ferry" });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(panel.getByRole("switch", { name: "Show SI Ferry" }).locator("img")).toBeVisible();
    await expect(toggle.locator("img")).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(host).toHaveAttribute("data-nyc-ferry-layer", "on");
    await expect.poll(() => ferryLayerIsVisible(page, "nycferry-route-line")).toBe(true);
    await expect.poll(() => ferryLayerIsVisible(page, "nycferry-landing-circles")).toBe(true);
    await expect(host).toHaveAttribute("data-ferry-layer", "on");
    await page.reload();
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    await expect(host).toHaveAttribute("data-nyc-ferry-layer", "on");
    const again = await openLayersPanel(page);
    const saved = again.getByRole("switch", { name: "Show NYC Ferry" });
    await expect(saved).toHaveAttribute("aria-checked", "true");
    await saved.click();
    await expect(host).toHaveAttribute("data-nyc-ferry-layer", "off");
    await expect.poll(() => ferryLayerIsVisible(page, "nycferry-route-line")).toBe(false);
  });

  test("tapping a visible landing keeps the camera, and closing restores it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForFerryLayers(page);
    await showNycFerryLayer(page);
    await jumpToWithMapPadding(page, ST_GEORGE_AT, 15);
    await waitForMapSettled(page);
    await expect.poll(() => pointIsComfortablyVisible(page, ST_GEORGE_AT)).toBe(true);
    const before = await readCamera(page, ST_GEORGE_AT);

    await tapFerryAt(page, ST_GEORGE_AT.lat, ST_GEORGE_AT.lon);
    await expect(page).toHaveURL(/\/stop\/nycf(?::|%3A)137/);
    await expect(page.getByRole("heading", { name: "St. George" })).toBeVisible({
      timeout: 15_000,
    });
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page, ST_GEORGE_AT), before);

    await page.locator(".sheet__back").click();
    await expect(page).toHaveURL(/\/$/);
    await expectCameraRestored(page, ST_GEORGE_AT, before);
  });

  test("tapping a landing under the sheet pans, and closing restores the camera", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForFerryLayers(page);
    await showNycFerryLayer(page);
    await hidePointUnderSheet(page, ST_GEORGE_AT);
    await waitForMapSettled(page);
    await expect.poll(() => pointIsComfortablyVisible(page, ST_GEORGE_AT)).toBe(false);
    const before = await readCamera(page, ST_GEORGE_AT);

    await tapFerryAt(page, ST_GEORGE_AT.lat, ST_GEORGE_AT.lon);
    await expect(page).toHaveURL(/\/stop\/nycf(?::|%3A)137/);
    await expect(page.getByRole("heading", { name: "St. George" })).toBeVisible({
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

  test("tapping a live boat keeps the camera, and closing restores it", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForFerryLayers(page);
    await showNycFerryLayer(page);
    await jumpToWithMapPadding(page, BOAT_AT, 15);
    await waitForMapSettled(page);
    await expect.poll(() => pointIsComfortablyVisible(page, BOAT_AT)).toBe(true);
    const before = await readCamera(page, BOAT_AT);

    await tapFerryAt(page, BOAT_AT.lat, BOAT_AT.lon);
    await expect(page).toHaveURL(/\/ferry\/1/);
    await expect(page.getByRole("heading", { name: "H200" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("NYC Ferry · Live")).toBeVisible();
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page, BOAT_AT), before);

    await page.locator(".sheet__back").click();
    await expect(page).toHaveURL(/\/$/);
    await expectCameraRestored(page, BOAT_AT, before);
  });
});
