import { expect, test, type Route } from "@playwright/test";
import { readFileSync } from "node:fs";
import { findNearbyForTravelFilter } from "../../config/nearby-sim-stops";
import { STOP_MONITORING_BATCH_SIZE } from "../../config/arrivals";
import {
  defaultLiveBoardJson,
  mockGtfsGeoApi,
} from "./helpers/mock-network-map-api";

const schedule = JSON.parse(readFileSync("src/data/gtfs-schedule.json", "utf8"));
const DOWNTOWN = { lat: 40.7118, lon: -74.0107 };
const SI_VICTORY = { lat: 40.6135, lon: -74.1235 };

/** Stop ids seen across the primary live board and tail monitoring batches. */
function uniqueMonitoredStopIds(
  liveBoardBatches: string[][],
  monitoringBatches: string[][],
): number {
  return new Set([...liveBoardBatches.flat(), ...monitoringBatches.flat()]).size;
}

test("Staten Island Victory (Both / all) batches 13 stops and still loads", async ({ page }) => {
  const nearby = findNearbyForTravelFilter(
    schedule,
    SI_VICTORY.lat,
    SI_VICTORY.lon,
    "all",
  );
  expect(nearby.stops.length).toBeGreaterThan(STOP_MONITORING_BATCH_SIZE);

  await page.addInitScript((home) => {
    localStorage.setItem("statentransit.resetGeoCache", "1");
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...home, at: new Date().toISOString() }),
    );
  }, SI_VICTORY);

  await mockGtfsGeoApi(page);

  const liveBoardBatches: string[][] = [];
  await page.route("**/api/live/board?*", (route) => {
    const ids =
      new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    liveBoardBatches.push(ids);
    expect(ids.length).toBeLessThanOrEqual(STOP_MONITORING_BATCH_SIZE);
    return route.fulfill({
      json: defaultLiveBoardJson(
        Object.fromEntries(ids.map((id) => [id, { stopCode: id, arrivals: [], alerts: [] }])),
      ),
    });
  });
  await page.route("**/api/stops/monitoring?*", (route) => {
    const ids =
      new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    expect(ids.length).toBeLessThanOrEqual(STOP_MONITORING_BATCH_SIZE);
    return route.fulfill({
      json: Object.fromEntries(
        ids.map((id) => [id, { stopCode: id, arrivals: [], alerts: [] }]),
      ),
    });
  });

  await page.goto("/");
  await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Couldn’t load arrivals.")).toHaveCount(0);
  expect(liveBoardBatches.length).toBeGreaterThanOrEqual(1);
});

test("nearby with more than 12 stops batches live board fetches and still loads", async ({
  page,
}) => {
  const nearby = findNearbyForTravelFilter(
    schedule,
    DOWNTOWN.lat,
    DOWNTOWN.lon,
    "all",
  );
  expect(nearby.stops.length).toBeGreaterThan(STOP_MONITORING_BATCH_SIZE);

  await page.addInitScript((home) => {
    localStorage.setItem("statentransit.resetGeoCache", "1");
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...home, at: new Date().toISOString() }),
    );
  }, DOWNTOWN);

  await mockGtfsGeoApi(page);

  const liveBoardBatches: string[][] = [];
  const monitoringBatches: string[][] = [];

  await page.route("**/api/live/board?*", (route) => {
    const ids =
      new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    liveBoardBatches.push(ids);
    expect(ids.length).toBeLessThanOrEqual(STOP_MONITORING_BATCH_SIZE);
    const monitoring = Object.fromEntries(
      ids.map((id) => [id, { stopCode: id, arrivals: [], alerts: [] }]),
    );
    return route.fulfill({ json: defaultLiveBoardJson(monitoring) });
  });

  await page.route("**/api/stops/monitoring?*", (route) => {
    const ids =
      new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    monitoringBatches.push(ids);
    expect(ids.length).toBeLessThanOrEqual(STOP_MONITORING_BATCH_SIZE);
    return route.fulfill({
      json: Object.fromEntries(
        ids.map((id) => [id, { stopCode: id, arrivals: [], alerts: [] }]),
      ),
    });
  });

  await page.goto("/");
  await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Couldn’t load arrivals.")).toHaveCount(0);

  expect(liveBoardBatches.length).toBeGreaterThanOrEqual(1);
  // Nearby stop cards render when `setStops` runs, before tail monitoring batches finish.
  await expect
    .poll(() => uniqueMonitoredStopIds(liveBoardBatches, monitoringBatches), {
      timeout: 20_000,
    })
    .toBe(nearby.stops.length);
  expect(monitoringBatches.length).toBeGreaterThanOrEqual(1);
});
test("arrivals show while the bus feed is still loading, and the map asks for buses again", async ({
  page,
}) => {
  await page.addInitScript((home) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...home, at: new Date().toISOString() }),
    );
  }, DOWNTOWN);
  await mockGtfsGeoApi(page);
  const row = (id: string) => ({ stopCode: id, arrivals: [], alerts: [] });
  const ids = (route: Route) =>
    new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
  await page.route("**/api/live/board?*", (route) =>
    route.fulfill({
      json: {
        ...defaultLiveBoardJson(Object.fromEntries(ids(route).map((id) => [id, row(id)]))),
        feedStatus: "pending",
      },
    }),
  );
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({ json: Object.fromEntries(ids(route).map((id) => [id, row(id)])) }),
  );

  await page.goto("/");
  await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({ timeout: 20_000 });
  const retry = page.waitForRequest("**/api/vehicles", { timeout: 20_000 });
  await expect(page.getByText("Buses aren't on the map yet.")).toHaveCount(0);
  await retry;
});
