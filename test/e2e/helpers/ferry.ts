import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { STATIC_DATA_MANIFEST } from "../../../config/static-data-manifest.ts";
import { waitForMapSettled } from "./network-map-ready";
import { waitE2eMapPaddingReady } from "./map-viewport-padding";
import { openLayersPanel } from "./layers-panel";

export const SIFERRY_ST_GEORGE = { latitude: 40.644169, longitude: -74.072201 };
export const NYCFERRY_ST_GEORGE = { latitude: 40.646072, longitude: -74.074231 };
export const SIFERRY_WHITEHALL = { latitude: 40.70136, longitude: -74.012666 };

const GEO_JSON = readFileSync(`client/public${STATIC_DATA_MANIFEST.gtfsGeo}`, "utf8");

export type MapHost = HTMLElement & {
  __maplibreMap?: import("maplibre-gl").Map;
  __tapFerryAt?: (lat: number, lon: number) => boolean;
  __readMapPadding?: () => { top: number; right: number; bottom: number; left: number };
};

export type CameraReading = {
  lat: number;
  lon: number;
  zoom: number;
  bearing: number;
  padRight: number;
  x: number;
  y: number;
};

export async function mockFerryGeo(page: Page) {
  await page.route("**/data/gtfs-geo-*.json", (route) =>
    route.fulfill({ contentType: "application/json", body: GEO_JSON }),
  );
  await page.route("**/api/gtfs/geo", (route) =>
    route.fulfill({ contentType: "application/json", body: GEO_JSON }),
  );
}

function siferryDepartures(stopId: string) {
  const dest = stopId === "sif:stgeorge" ? "sif:whitehall" : "sif:stgeorge";
  const now = Date.now();
  return {
    agencyId: "nyc-dot-siferry",
    mode: "ferry",
    routeId: "SIF",
    timezone: "America/New_York",
    asOf: new Date().toISOString(),
    scheduleBuiltAt: "2026-12-30T18:33:54.730Z",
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

function nycferryDepartures(stopId: string) {
  const now = Date.now();
  return {
    agencyId: "nyc-ferry",
    mode: "ferry",
    routeId: "SG",
    timezone: "America/New_York",
    asOf: new Date().toISOString(),
    scheduleBuiltAt: "2026-12-30T19:05:07.907Z",
    realtime: "ok",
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

export async function mockFerryApis(
  page: Page,
  options: { siferryStatus?: number; nycferryStatus?: number } = {},
) {
  const siferryStatus = options.siferryStatus ?? 200;
  const nycferryStatus = options.nycferryStatus ?? 200;
  await page.route("**/api/schedule/departures*", (route) => {
    const stopId = new URL(route.request().url()).searchParams.get("stopId") ?? "";
    if (stopId.startsWith("sif:")) {
      if (siferryStatus !== 200) {
        return route.fulfill({ status: siferryStatus, json: { error: "unavailable" } });
      }
      return route.fulfill({ json: siferryDepartures(stopId) });
    }
    if (stopId.startsWith("nycf:")) {
      if (nycferryStatus !== 200) {
        return route.fulfill({ status: nycferryStatus, json: { error: "unavailable" } });
      }
      return route.fulfill({ json: nycferryDepartures(stopId) });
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

export async function openHomeAt(
  page: Page,
  coords: { latitude: number; longitude: number },
) {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation(coords);
  await page.addInitScript((value) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...value, at: new Date().toISOString(), source: "gps" }),
    );
  }, { lat: coords.latitude, lon: coords.longitude });
  await page.goto("/");
}

export async function waitForFerryLayers(page: Page) {
  const host = page.locator(".network-map-host");
  await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
  await expect(host).toHaveAttribute("data-ferry-layer", "on", { timeout: 20_000 });
  await expect(host).toHaveAttribute("data-nyc-ferry-layer", "off", { timeout: 20_000 });
  await waitE2eMapPaddingReady(page);
  await waitForMapSettled(page);
}

export async function showNycFerryLayer(page: Page) {
  const panel = await openLayersPanel(page);
  const toggle = panel.getByRole("switch", { name: "Show NYC Ferry" });
  if ((await toggle.getAttribute("aria-checked")) !== "true") {
    await toggle.click();
  }
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-nyc-ferry-layer", "on");
  await panel.getByRole("button", { name: "Close layers" }).click();
  await expect(panel).toHaveCount(0);
}

export async function tapFerryAt(page: Page, lat: number, lon: number) {
  await expect
    .poll(async () =>
      page.locator(".network-map-host").evaluate(
        (el, point) => {
          const host = el as MapHost;
          return host.__tapFerryAt?.(point.lat, point.lon) ?? false;
        },
        { lat, lon },
      ),
    )
    .toBe(true);
}

export async function readCamera(page: Page, at: { lat: number; lon: number }) {
  return page.evaluate(({ lat, lon }) => {
    const host = document.querySelector(".network-map-host") as MapHost;
    const map = host.__maplibreMap!;
    const c = map.getCenter();
    const pad = map.getPadding();
    const projected = map.project([lon, lat]);
    return {
      lat: c.lat,
      lon: c.lng,
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      padRight: pad.right ?? 0,
      x: projected.x,
      y: projected.y,
    };
  }, at);
}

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

export function expectCameraClose(actual: CameraReading, expected: CameraReading) {
  expect(cameraPoseIsClose(actual, expected)).toBe(true);
}

export async function expectCameraRestored(
  page: Page,
  at: { lat: number; lon: number },
  expected: CameraReading,
) {
  await expect.poll(async () => cameraIsClose(await readCamera(page, at), expected)).toBe(true);
}

export async function pointIsComfortablyVisible(
  page: Page,
  at: { lat: number; lon: number },
) {
  return page.evaluate(({ lat, lon }) => {
    const host = document.querySelector(".network-map-host") as MapHost;
    const map = host.__maplibreMap!;
    const pad = host.__readMapPadding?.() ?? { top: 0, right: 0, bottom: 0, left: 0 };
    const { x, y } = map.project([lon, lat]);
    const margin = 28;
    return (
      x >= pad.left + margin &&
      x <= host.clientWidth - pad.right - margin &&
      y >= pad.top + margin &&
      y <= host.clientHeight - pad.bottom - margin
    );
  }, at);
}

export async function hidePointUnderSheet(
  page: Page,
  at: { lat: number; lon: number },
) {
  await page.evaluate(({ lat, lon }) => {
    const host = document.querySelector(".network-map-host") as MapHost;
    const map = host.__maplibreMap!;
    map.jumpTo({ center: [lon, lat], zoom: 15, duration: 0 });
    const projected = map.project([lon, lat]);
    map.panBy([0, projected.y - (host.clientHeight - 48)], { duration: 0 });
  }, at);
}

export async function ferryLayerIsVisible(page: Page, layerId: string) {
  return page.evaluate((id) => {
    const host = document.querySelector(".network-map-host") as MapHost;
    const map = host.__maplibreMap;
    if (!map?.getLayer(id)) return false;
    return map.getLayoutProperty(id, "visibility") !== "none";
  }, layerId);
}
