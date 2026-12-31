import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const STOP = { id: "200535", lat: 40.612738, lon: -74.12654 };

const NOW = new Date("2026-12-31T17:00:00.000Z");

function scheduledArrival(route: string, tripId: string, minutes: number) {
  const at = new Date(NOW.getTime() + minutes * 60_000).toISOString();
  return {
    lineRef: `MTA NYCT_${route}`,
    routeShortName: route,
    directionId: 0,
    destinationName: "Midtown",
    expectedArrivalTime: null,
    aimedArrivalTime: at,
    minutesAway: minutes,
    distanceFromStopMeters: null,
    numberOfStopsAway: null,
    proximityText: null,
    occupancy: null,
    trackingState: "scheduled",
    vehicleRecordedAtTime: null,
    vehicleRef: null,
    tripId,
    schedulePunctuality: null,
    scheduleDeltaMinutes: null,
    observationAgeSeconds: null,
  };
}

test("later departures add scheduled rows without a new API call or a scroll jump", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.clock.install({ time: NOW });
  await mockNetworkMapApi(page);
  await page.route(`**/api/stops/${STOP.id}`, (route) =>
    route.fulfill({
      json: {
        id: STOP.id,
        code: STOP.id,
        name: "VICTORY BLVD/MOUNTAINVIEW AV",
        lat: STOP.lat,
        lon: STOP.lon,
        direction: null,
        routes: [],
      },
    }),
  );
  await page.route(`**/api/stops/${STOP.id}/monitoring`, (route) =>
    route.fulfill({
      json: {
        stopCode: STOP.id,
        responseTimestamp: NOW.toISOString(),
        fetchedAt: NOW.toISOString(),
        arrivals: [
          scheduledArrival("SIM3", "shown-1", 8),
          scheduledArrival("SIM3", "shown-2", 18),
          scheduledArrival("SIM3", "shown-3", 28),
        ],
        alerts: [],
      },
    }),
  );

  const apiCalls: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/")) apiCalls.push(url.pathname);
  });

  const tripIds = () =>
    page.locator("[data-trip-id]").evaluateAll((rows) =>
      rows.flatMap((row) => (row.getAttribute("data-trip-id") ?? "").split(" ").filter(Boolean)),
    );

  await page.goto(`/stop/${STOP.id}`);
  const button = page.getByRole("button", { name: "Show later departures" });
  await expect(button).toBeVisible({ timeout: 20_000 });
  await expect.poll(tripIds).toEqual(["shown-1", "shown-2", "shown-3"]);

  const sheet = page.locator(".sheet__content");
  await page.getByRole("button", { name: /Resize panel/ }).click();
  await sheet.evaluate((el) => {
    el.scrollTop = 24;
  });
  const scrollBefore = await sheet.evaluate((el) => el.scrollTop);
  const apiBefore = apiCalls.length;

  await button.click();
  await expect.poll(async () => (await tripIds()).length, { timeout: 20_000 }).toBeGreaterThan(3);
  const afterFirst = await tripIds();
  expect(afterFirst.slice(0, 3)).toEqual(["shown-1", "shown-2", "shown-3"]);

  await button.click();
  await expect
    .poll(async () => (await tripIds()).length, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(afterFirst.length);
  const afterSecond = await tripIds();
  expect(afterSecond.length).toBeGreaterThanOrEqual(afterFirst.length);
  expect(new Set(afterSecond).size).toBe(afterSecond.length);

  expect(apiCalls.length).toBe(apiBefore);
  expect(await sheet.evaluate((el) => el.scrollTop)).toBe(scrollBefore);

  await expect(button).toBeVisible();
  await button.click();
  await expect(page.getByRole("button", { name: "Show later departures" })).toHaveCount(0);
});
