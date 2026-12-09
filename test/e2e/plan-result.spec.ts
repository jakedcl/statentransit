import { expect, test, type Page } from "@playwright/test";
import type { StopArrival, TripPlanOption } from "../../client/lib/types";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const destination = { label: "College of Staten Island", lat: 40.608772, lon: -74.153263 };
const liveArrival = {
  trackingState: "live",
  expectedArrivalTime: "2026-12-02T23:58:00.000Z",
} satisfies Partial<StopArrival>;

const trip = {
  routeShortName: "SIM33C", directionId: 0, patternId: "test",
  boardStopId: "1", boardStopName: "W 23 ST/8 AV",
  alightStopId: "2", alightStopName: "VICTORY BLVD/WILLOWBROOK PK",
  boardLat: 40.741, boardLon: -73.9897,
  alightLat: destination.lat, alightLon: destination.lon,
  walkToMinutes: 4, rideMinutesEstimate: 51, walkFromMinutes: 9,
  waitMinutes: 4, totalMinutesEstimate: 74,
  nextArrivals: [], pathCoords: [], pathStopIds: [],
} satisfies TripPlanOption;

function planResult(page: Page, routeShort: string) {
  return page.locator(
    `[role='listitem']:has(.route-badge:text-is("${routeShort}")) button.plan-result`,
  );
}

async function chooseDestination(page: Page) {
  await mockNetworkMapApi(page);
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: "2026-12-02T12:00:00.000Z",
        fetchedAt: "2026-12-02T12:00:00.000Z",
        source: "fixture",
        vehicles: [],
        routes: [],
      },
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().setGeolocation({ latitude: 40.741, longitude: -73.9897 });
  await page.context().grantPermissions(["geolocation"]);
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Flatiron", results: [] } }),
  );
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({ json: { results: [destination] } }),
  );
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [] } }),
  );
  await page.goto("/plan");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("Flatiron");
  await page.getByLabel("To", { exact: true }).fill("College");
  await page.getByRole("option", { name: /college of staten island/i }).click();
}

test("result cards show departure wait, stop names, and honest service labels", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-02T22:58:00.000Z"));
  await page.route("**/api/trip/plan?*", (route) => route.fulfill({ json: { options: [
    {
      ...trip,
      nextArrivals: [
        liveArrival,
        { trackingState: "stale", aimedArrivalTime: "2026-12-03T00:10:00.000Z" },
        { ...liveArrival, expectedArrivalTime: "2026-12-03T00:20:00.000Z" },
      ],
    },
    {
      ...trip, routeShortName: "SIM31", waitMinutes: 0, totalMinutesEstimate: 60,
      nextArrivals: [{ trackingState: "not_monitored", aimedArrivalTime: "2026-12-03T00:40:00.000Z" }],
    },
    { ...trip, routeShortName: "SIM3", waitMinutes: null, totalMinutesEstimate: 80 },
  ] } }));
  await chooseDestination(page);

  const live = planResult(page, "SIM33C");
  await expect(live).toContainText("W 23 St / 8 Av");
  await expect(live).toContainText("Victory Blvd / Willowbrook Pk");
  await expect(live.locator(".plan-result__stop").first()).toHaveCSS("-webkit-line-clamp", "2");
  await expect(live.locator(".plan-result__departure")).toHaveText(/4\s*min/);
  await expect(live.locator(".plan-result__footer")).toHaveText("Live · next 6:58, 7:20");
  await expect(live.locator(".plan-result__footer")).not.toHaveCSS("color", "rgb(0, 147, 60)");
  await live.click();
  await expect(live).toHaveAttribute("aria-pressed", "true");

  const due = planResult(page, "SIM31");
  await expect(due).toContainText("Now");
  await expect(due.locator(".plan-result__footer")).toHaveText("Scheduled · next 7:40");
  const estimate = planResult(page, "SIM3");
  await expect(estimate).toContainText("Arrive about 7:18 PM");
  await expect(estimate.locator(".plan-result__departure")).toHaveCount(0);
});

test("loading skeletons, retry, and no-route states follow the planner flow", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/api/trip/plan?*", async (route) => {
    requests.push(route.request().url());
    if (requests.length === 1) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await route.fulfill({ status: 500, json: {} });
      return;
    }
    await route.fulfill({ json: { options: [] } });
  });
  await chooseDestination(page);
  const results = page.locator(".plan-results");
  await expect(results).toHaveAttribute("aria-busy", "true");
  await expect(results.locator(".plan-result__hit--skeleton")).toHaveCount(2);
  await expect(page.getByText("Planning your trip…")).toHaveCount(0);
  await expect(page.getByText("Couldn’t plan this trip.")).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toHaveClass(/ui-btn--primary/);
  await retry.click();
  await expect(page.getByText("No direct SIM for this trip.")).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1]).toBe(requests[0]);
  const change = page.getByRole("button", { name: "Change start" });
  await expect(change).toHaveClass(/ui-btn--secondary/);
  await change.click();
  await expect(page.getByLabel("From", { exact: true })).toBeFocused();
});

test("a route without wait or arrival data says no live bus yet", async ({ page }) => {
  await page.route("**/api/trip/plan?*", (route) => route.fulfill({ json: {
    options: [{ ...trip, waitMinutes: null, totalMinutesEstimate: null }],
  } }));
  await chooseDestination(page);
  const card = planResult(page, "SIM33C");
  await expect(card.getByText("No live bus yet", { exact: true })).toBeVisible();
  await expect(card).not.toContainText("—");
  await expect(card.locator(".plan-result__departure")).toHaveCount(0);
});

test("options without a live wait show next scheduled departures instead of inventing a wait", async ({ page }) => {
  await page.route("**/api/trip/plan?*", (route) => route.fulfill({ json: {
    options: [
      {
        ...trip, waitMinutes: null, totalMinutesEstimate: null,
        scheduledDepartures: [
          "2026-12-02T23:42:00.000Z",
          "2026-12-03T00:10:00.000Z",
          "2026-12-03T00:40:00.000Z",
        ],
      },
      { ...trip, routeShortName: "SIM31", waitMinutes: null, totalMinutesEstimate: null, scheduledDepartures: [] },
    ],
  } }));
  await chooseDestination(page);

  const scheduled = planResult(page, "SIM33C");
  await expect(scheduled.locator(".plan-result__footer")).toHaveText("Next scheduled 6:42, 7:10, 7:40");
  await expect(scheduled.locator(".plan-result__departure")).toHaveCount(0);
  await expect(scheduled.locator(".plan-result__now")).toHaveCount(0);
  await expect(scheduled.locator(".plan-result__arrive")).toHaveCount(0);

  const nothing = planResult(page, "SIM31");
  await expect(nothing.getByText("No live bus yet", { exact: true })).toBeVisible();
  await expect(nothing).not.toContainText("Next scheduled");
});
