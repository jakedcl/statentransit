import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { STATIC_DATA_MANIFEST } from "../../config/static-data-manifest.ts";
import { mockNetworkMapApi, routeArrivalsPollBatchStatic } from "./helpers/mock-network-map-api";
import { openLayersPanel } from "./helpers/layers-panel";
import { waitForMapSettled } from "./helpers/network-map-ready";
import { jumpToWithMapPadding, waitE2eMapPaddingReady } from "./helpers/map-viewport-padding";

const ST_GEORGE = { latitude: 40.646072, longitude: -74.074231 };
const GEO_JSON = readFileSync(`client/public${STATIC_DATA_MANIFEST.gtfsGeo}`, "utf8");

const NEXT_BOATS = {
  agencyId: "nyc-ferry",
  mode: "ferry",
  routeId: "SG",
  timezone: "America/New_York",
  asOf: new Date().toISOString(),
  scheduleBuiltAt: "2026-12-30T19:05:07.907Z",
  realtime: "ok",
};

function departuresFor(stopId: string) {
  const now = Date.now();
  return {
    ...NEXT_BOATS,
    stopId,
    stopName: stopId === "nycf:137" ? "St. George" : "NYC Ferry landing",
    destinationStopId: null,
    destinationName: null,
    departures: [0, 1, 2, 3, 4, 5].map((i) => ({
      tripId: `${stopId}-${i}`,
      stopId,
      destinationStopId: i % 2 === 0 ? "nycf:87" : "nycf:138",
      departureTime: new Date(now + (i + 1) * 12 * 60_000).toISOString(),
      arrivalTime: new Date(now + (i + 1) * 12 * 60_000 + 20 * 60_000).toISOString(),
      serviceId: "weekday",
      serviceDate: "2026-12-30",
      routeId: "SG",
      headsign: i % 2 === 0 ? "Wall St/Pier 11" : "Midtown West 39th St-Pier 79",
      status: i === 0 ? "live" : "scheduled",
      scheduledDepartureTime: new Date(now + (i + 1) * 12 * 60_000).toISOString(),
      vehicleId: i === 0 ? "1" : null,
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

async function mockNycFerryApis(page: Page) {
  await page.route("**/api/schedule/departures*", (route) => {
    const stopId = new URL(route.request().url()).searchParams.get("stopId") ?? "";
    if (stopId.startsWith("nycf:")) {
      return route.fulfill({ json: departuresFor(stopId) });
    }
    if (stopId.startsWith("sif:")) {
      return route.fulfill({
        json: {
          agencyId: "nyc-dot-siferry",
          mode: "ferry",
          routeId: "SIF",
          stopId,
          stopName: "St. George Ferry Terminal",
          destinationStopId: "sif:whitehall",
          destinationName: "Whitehall Ferry Terminal",
          timezone: "America/New_York",
          asOf: new Date().toISOString(),
          scheduleBuiltAt: "2026-12-30T18:33:54.730Z",
          departures: [],
        },
      });
    }
    return route.fulfill({ status: 404, json: { error: "unknown_stop" } });
  });
  await page.route("**/api/ferry/vehicles*", (route) =>
    route.fulfill({
      json: {
        agencyId: "nyc-ferry",
        fetchedAt: new Date().toISOString(),
        vehicles: [
          {
            vehicleId: "1",
            tripId: "3233",
            routeId: "SG",
            label: "H200",
            lat: 40.7012,
            lon: -74.0124,
            bearing: 40,
          },
        ],
      },
    }),
  );
  await page.route("**/api/alerts*", (route) =>
    route.fulfill({
      json: {
        fetchedAt: new Date().toISOString(),
        alerts: [
          {
            situationId: "nycf:sg-holiday",
            summary: "NYC Ferry St. George holiday schedule",
            description: "SG boats run a holiday timetable.",
            affectedLineRefs: ["SG"],
            agencyId: "nyc-ferry",
          },
        ],
      },
    }),
  );
}

type MapHost = HTMLElement & {
  __maplibreMap?: import("maplibre-gl").Map;
  __tapFerryAt?: (lat: number, lon: number) => boolean;
  __readMapPadding?: () => { top: number; right: number; bottom: number; left: number };
};

async function waitForNycFerryMap(page: Page) {
  const host = page.locator(".network-map-host");
  await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
  await expect(host).toHaveAttribute("data-nyc-ferry-layer", "on", { timeout: 20_000 });
  await waitE2eMapPaddingReady(page);
  await waitForMapSettled(page);
}

async function tapStGeorgeLanding(page: Page) {
  await expect
    .poll(async () =>
      page.locator(".network-map-host").evaluate((el) => {
        const host = el as MapHost;
        return host.__tapFerryAt?.(40.646072, -74.074231) ?? false;
      }),
    )
    .toBe(true);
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

test.describe("NYC Ferry", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
    await mockFerryGeo(page);
    await mockNycFerryApis(page);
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
    await openHomeAtStGeorge(page);
    const ferry = page.getByRole("region", { name: "Nearby NYC Ferry" });
    await expect(ferry).toBeVisible({ timeout: 20_000 });
    await expect(ferry).toContainText("St. George");
    await expect(ferry).toContainText("Live");
    await expect(ferry).toContainText("$5.00");
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
  });

  test("tapping a landing shows live and scheduled departures", async ({ page }) => {
    await page.goto("/");
    await waitForNycFerryMap(page);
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
      map.jumpTo({ center: [-74.074231, 40.646072], zoom: 15 });
      if (!map.loaded()) {
        await new Promise<void>((resolve) => map.once("idle", resolve));
      }
    });
    await tapStGeorgeLanding(page);
    await expect(page.getByRole("heading", { name: "St. George" })).toBeVisible({
      timeout: 15_000,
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

  test("the layer toggle hides NYC Ferry", async ({ page }) => {
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-nyc-ferry-layer", "on", { timeout: 20_000 });
    const panel = await openLayersPanel(page);
    const toggle = panel.getByRole("switch", { name: "Show NYC Ferry" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(host).toHaveAttribute("data-nyc-ferry-layer", "off");
  });

  test("tapping a visible landing keeps the camera, and closing restores it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForNycFerryMap(page);
    await jumpToWithMapPadding(page, { lat: 40.646072, lon: -74.074231 }, 15);
    await waitForMapSettled(page);
    const before = await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as MapHost;
      const map = host.__maplibreMap!;
      const c = map.getCenter();
      return { lat: c.lat, lon: c.lng, zoom: map.getZoom() };
    });

    await tapStGeorgeLanding(page);
    await expect(page).toHaveURL(/\/stop\/nycf(?::|%3A)137/);
    await expect(page.getByRole("heading", { name: "St. George" })).toBeVisible({
      timeout: 15_000,
    });
    await waitForMapSettled(page);
    const opened = await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as MapHost;
      const map = host.__maplibreMap!;
      const c = map.getCenter();
      return { lat: c.lat, lon: c.lng, zoom: map.getZoom() };
    });
    expect(Math.abs(opened.lat - before.lat)).toBeLessThan(0.0004);
    expect(Math.abs(opened.lon - before.lon)).toBeLessThan(0.0004);

    await page.locator(".sheet__back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect
      .poll(async () => {
        const restored = await page.evaluate(() => {
          const host = document.querySelector(".network-map-host") as MapHost;
          const map = host.__maplibreMap!;
          const c = map.getCenter();
          return { lat: c.lat, lon: c.lng, zoom: map.getZoom() };
        });
        return (
          Math.abs(restored.lat - before.lat) < 0.0004 &&
          Math.abs(restored.lon - before.lon) < 0.0004 &&
          Math.abs(restored.zoom - before.zoom) < 0.08
        );
      })
      .toBe(true);
  });

  test("tapping a live boat keeps the camera, and closing restores it", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForNycFerryMap(page);
    await jumpToWithMapPadding(page, { lat: 40.7012, lon: -74.0124 }, 15);
    await waitForMapSettled(page);
    const before = await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as MapHost;
      const map = host.__maplibreMap!;
      const c = map.getCenter();
      return { lat: c.lat, lon: c.lng, zoom: map.getZoom() };
    });

    await expect
      .poll(async () =>
        page.locator(".network-map-host").evaluate((el) => {
          const host = el as MapHost;
          return host.__tapFerryAt?.(40.7012, -74.0124) ?? false;
        }),
      )
      .toBe(true);
    await expect(page).toHaveURL(/\/ferry\/1/);
    await expect(page.getByRole("heading", { name: "H200" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("NYC Ferry · Live")).toBeVisible();
    await waitForMapSettled(page);
    const opened = await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as MapHost;
      const map = host.__maplibreMap!;
      const c = map.getCenter();
      return { lat: c.lat, lon: c.lng, zoom: map.getZoom() };
    });
    expect(Math.abs(opened.lat - before.lat)).toBeLessThan(0.0004);
    expect(Math.abs(opened.lon - before.lon)).toBeLessThan(0.0004);

    await page.locator(".sheet__back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect
      .poll(async () => {
        const restored = await page.evaluate(() => {
          const host = document.querySelector(".network-map-host") as MapHost;
          const map = host.__maplibreMap!;
          const c = map.getCenter();
          return { lat: c.lat, lon: c.lng, zoom: map.getZoom() };
        });
        return (
          Math.abs(restored.lat - before.lat) < 0.0004 &&
          Math.abs(restored.lon - before.lon) < 0.0004 &&
          Math.abs(restored.zoom - before.zoom) < 0.08
        );
      })
      .toBe(true);
  });
});
