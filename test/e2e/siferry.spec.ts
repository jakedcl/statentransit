import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { STATIC_DATA_MANIFEST } from "../../config/static-data-manifest.ts";
import { mockNetworkMapApi, routeArrivalsPollBatchStatic } from "./helpers/mock-network-map-api";
import { openLayersPanel } from "./helpers/layers-panel";
import { waitForMapSettled } from "./helpers/network-map-ready";
import { jumpToWithMapPadding, waitE2eMapPaddingReady } from "./helpers/map-viewport-padding";

const ST_GEORGE = { latitude: 40.644169, longitude: -74.072201 };
const GEO_JSON = readFileSync(`client/public${STATIC_DATA_MANIFEST.gtfsGeo}`, "utf8");

const NEXT_BOATS = {
  agencyId: "nyc-dot-siferry",
  mode: "ferry",
  routeId: "SIF",
  timezone: "America/New_York",
  asOf: new Date().toISOString(),
  scheduleBuiltAt: "2026-12-30T18:33:54.730Z",
};

function departuresFor(stopId: string) {
  const dest = stopId === "sif:stgeorge" ? "sif:whitehall" : "sif:stgeorge";
  const now = Date.now();
  return {
    ...NEXT_BOATS,
    stopId,
    stopName: stopId === "sif:stgeorge" ? "St. George Ferry Terminal" : "Whitehall Ferry Terminal",
    destinationStopId: dest,
    destinationName: dest === "sif:whitehall" ? "Whitehall Ferry Terminal" : "St. George Ferry Terminal",
    departures: [0, 1, 2, 3, 4, 5].map((i) => ({
      tripId: `${stopId}-${i}`,
      stopId,
      destinationStopId: dest,
      departureTime: new Date(now + (i + 1) * 15 * 60_000).toISOString(),
      arrivalTime: new Date(now + (i + 1) * 15 * 60_000 + 25 * 60_000).toISOString(),
      serviceId: "weekday",
      serviceDate: "2026-12-30",
    })),
  };
}

async function mockFerryGeo(page: Page) {
  await page.route("**/data/gtfs-geo-*.json", (route) =>
    route.fulfill({ contentType: "application/json", body: GEO_JSON }),
  );
  await page.route("**/api/gtfs/geo", (route) =>
    route.fulfill({ contentType: "application/json", body: GEO_JSON }),
  );
}

async function mockFerrySchedule(page: Page, status = 200) {
  await page.route("**/api/schedule/departures*", (route) => {
    if (status !== 200) {
      return route.fulfill({ status, json: { error: "unavailable" } });
    }
    const stopId = new URL(route.request().url()).searchParams.get("stopId") ?? "sif:stgeorge";
    if (!stopId.startsWith("sif:")) {
      return route.fulfill({ status: 404, json: { error: "unknown_stop" } });
    }
    return route.fulfill({ json: departuresFor(stopId) });
  });
}

type MapHost = HTMLElement & {
  __maplibreMap?: import("maplibre-gl").Map;
  __tapFerryAt?: (lat: number, lon: number) => boolean;
  __readMapPadding?: () => { top: number; right: number; bottom: number; left: number };
};

async function readCamera(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as MapHost;
    const map = host.__maplibreMap!;
    const c = map.getCenter();
    const pad = map.getPadding();
    const projected = map.project([-74.072201, 40.644169]);
    return {
      lat: c.lat,
      lon: c.lng,
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      padRight: pad.right ?? 0,
      x: projected.x,
      y: projected.y,
    };
  });
}

type CameraReading = {
  lat: number;
  lon: number;
  zoom: number;
  bearing: number;
  padRight: number;
  x: number;
  y: number;
};

function cameraPoseIsClose(actual: CameraReading, expected: CameraReading) {
  return (
    Math.abs(actual.lat - expected.lat) < 0.0004 &&
    Math.abs(actual.lon - expected.lon) < 0.0004 &&
    Math.abs(actual.zoom - expected.zoom) < 0.08 &&
    Math.abs(actual.bearing - expected.bearing) < 1
  );
}

function cameraIsClose(actual: CameraReading, expected: CameraReading) {
  return (
    cameraPoseIsClose(actual, expected) &&
    Math.abs(actual.padRight - expected.padRight) < 1 &&
    Math.abs(actual.x - expected.x) < 2 &&
    Math.abs(actual.y - expected.y) < 2
  );
}

function expectCameraClose(actual: CameraReading, expected: CameraReading) {
  expect(cameraPoseIsClose(actual, expected)).toBe(true);
}

async function expectCameraRestored(page: Page, expected: CameraReading) {
  await expect.poll(async () => cameraIsClose(await readCamera(page), expected)).toBe(true);
}

async function waitForFerryMap(page: Page) {
  const host = page.locator(".network-map-host");
  await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
  await expect(host).toHaveAttribute("data-ferry-layer", "on", { timeout: 20_000 });
  await waitE2eMapPaddingReady(page);
  await waitForMapSettled(page);
}

async function tapStGeorgeTerminal(page: Page) {
  await expect
    .poll(async () =>
      page.locator(".network-map-host").evaluate((el) => {
        const host = el as MapHost;
        return host.__tapFerryAt?.(40.644169, -74.072201) ?? false;
      }),
    )
    .toBe(true);
}

async function terminalIsComfortablyVisible(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as MapHost;
    const map = host.__maplibreMap!;
    const pad = host.__readMapPadding?.() ?? { top: 0, right: 0, bottom: 0, left: 0 };
    const { x, y } = map.project([-74.072201, 40.644169]);
    const margin = 28;
    return (
      x >= pad.left + margin &&
      x <= host.clientWidth - pad.right - margin &&
      y >= pad.top + margin &&
      y <= host.clientHeight - pad.bottom - margin
    );
  });
}

async function openHomeAtStGeorge(page: Page) {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation(ST_GEORGE);
  await page.addInitScript((coords) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...coords, at: new Date().toISOString(), source: "gps" }),
    );
  }, { lat: ST_GEORGE.latitude, lon: ST_GEORGE.longitude });
  await page.goto("/");
}

test.describe("Staten Island Ferry", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
    await mockFerryGeo(page);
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

  test("geolocation at St. George shows the ferry row", async ({ page }) => {
    await mockFerrySchedule(page);
    await openHomeAtStGeorge(page);
    const ferry = page.getByRole("region", { name: "Nearby ferry" });
    await expect(ferry).toBeVisible({ timeout: 20_000 });
    await expect(ferry).toContainText("St. George Ferry Terminal");
    await expect(ferry).toContainText("Scheduled");
    await expect(ferry).toContainText("Free");
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
  });

  test("tapping a terminal shows departures in both directions", async ({ page }) => {
    await mockFerrySchedule(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-ferry-layer", "on", {
      timeout: 20_000,
    });
    await page.locator(".network-map-host").evaluate(async (el) => {
      const host = el as HTMLElement & {
        __maplibreMap?: {
          jumpTo: (opts: { center: [number, number]; zoom: number }) => void;
          once: (event: string, fn: () => void) => void;
          loaded: () => boolean;
        };
      };
      const map = host.__maplibreMap;
      if (!map) return;
      map.jumpTo({ center: [-74.072201, 40.644169], zoom: 15 });
      if (!map.loaded()) {
        await new Promise<void>((resolve) => map.once("idle", resolve));
      }
    });
    await expect
      .poll(async () =>
        page.locator(".network-map-host").evaluate((el) => {
          const host = el as HTMLElement & {
            __tapFerryAt?: (lat: number, lon: number) => boolean;
          };
          return host.__tapFerryAt?.(40.644169, -74.072201) ?? false;
        }),
      )
      .toBe(true);
    await expect(page.getByRole("heading", { name: "St. George Ferry Terminal" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Scheduled · Free", { exact: true })).toBeVisible();
    await expect(page.getByText("About 25 min crossing")).toBeVisible();
    await expect(page.getByRole("heading", { name: "To Whitehall" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "To St. George" })).toBeVisible();
  });

  test("tapping a visible terminal keeps the camera, and closing restores it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockFerrySchedule(page);
    await page.goto("/");
    await waitForFerryMap(page);
    await jumpToWithMapPadding(page, { lat: 40.644169, lon: -74.072201 }, 15);
    await waitForMapSettled(page);
    await expect.poll(() => terminalIsComfortablyVisible(page)).toBe(true);
    const before = await readCamera(page);

    await tapStGeorgeTerminal(page);
    await expect(page).toHaveURL(/\/stop\/sif(?::|%3A)stgeorge/);
    await expect(page.getByRole("heading", { name: "St. George Ferry Terminal" })).toBeVisible({
      timeout: 15_000,
    });
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), before);

    await page.locator(".sheet__back").click();
    await expect(page).toHaveURL(/\/$/);
    await expectCameraRestored(page, before);
  });

  test("tapping a terminal under the sheet pans, and closing restores the camera", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockFerrySchedule(page);
    await page.goto("/");
    await waitForFerryMap(page);
    await page.locator(".network-map-host").evaluate(() => {
      const host = document.querySelector(".network-map-host") as MapHost;
      const map = host.__maplibreMap!;
      map.jumpTo({ center: [-74.072201, 40.644169], zoom: 15, duration: 0 });
      const projected = map.project([-74.072201, 40.644169]);
      map.panBy([0, projected.y - (host.clientHeight - 48)], { duration: 0 });
    });
    await waitForMapSettled(page);
    await expect.poll(() => terminalIsComfortablyVisible(page)).toBe(false);
    const before = await readCamera(page);

    await tapStGeorgeTerminal(page);
    await expect(page).toHaveURL(/\/stop\/sif(?::|%3A)stgeorge/);
    await expect(page.getByRole("heading", { name: "St. George Ferry Terminal" })).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(async () => {
        const opened = await readCamera(page);
        return (
          Math.abs(opened.lat - before.lat) > 0.0004 || Math.abs(opened.lon - before.lon) > 0.0004
        );
      })
      .toBe(true);
    await expect.poll(() => terminalIsComfortablyVisible(page)).toBe(true);

    await page.locator(".sheet__back").click();
    await expect(page).toHaveURL(/\/$/);
    await expectCameraRestored(page, before);
  });

  test("a boat on the water moves, opens its estimate, and follows the layer toggle", async ({
    page,
  }) => {
    await page.route("**/api/schedule/departures*", (route) => {
      const stopId = new URL(route.request().url()).searchParams.get("stopId") ?? "sif:stgeorge";
      const body = departuresFor(stopId);
      const left = Date.now() - 10 * 60_000;
      body.departures = [
        {
          ...body.departures[0]!,
          departureTime: new Date(left).toISOString(),
          arrivalTime: new Date(left + 25 * 60_000).toISOString(),
        },
      ];
      return route.fulfill({ json: body });
    });
    await page.goto("/");
    await waitForFerryMap(page);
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

  test("the layer toggle hides ferries", async ({ page }) => {
    await mockFerrySchedule(page);
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-ferry-layer", "on", { timeout: 20_000 });
    const panel = await openLayersPanel(page);
    const toggle = panel.getByRole("switch", { name: "Show SI Ferry" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(host).toHaveAttribute("data-ferry-layer", "off");
  });

  test("buses still load when the ferry endpoint 500s", async ({ page }) => {
    await mockFerrySchedule(page, 500);
    await openHomeAtStGeorge(page);
    await expect(page.getByRole("heading", { name: "Nearby stops" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Nearby ferry" })).toHaveCount(0);
    await expect(page.getByText("Couldn’t load arrivals.")).toHaveCount(0);
  });
});
