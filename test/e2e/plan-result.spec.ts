import { expect, test } from "@playwright/test";
import {
  liveMonitoring,
  mockPlanner,
  mockPlannerTrip,
  openPlannerTrip,
} from "./helpers/mock-planner";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

function planCard(page: import("@playwright/test").Page, routeShort: string) {
  return page.locator(`article.plan-result:has([data-route="${routeShort}"])`);
}

test("result cards show timetable leave and arrive times, and Live only on live times", async ({
  page,
}) => {
  const liveAt = "2027-01-05T12:00:00.000Z";
  await mockPlannerTrip(page, {
    monitoring: liveMonitoring({ expectedArrivalTime: liveAt }),
  });
  await openPlannerTrip(page);

  const live = planCard(page, "SIM4");
  await expect(live).toBeVisible();
  await expect(live).toContainText("Arrives first");
  await expect(live).toContainText("Eltingville Transit Center");
  await expect(live.locator(".plan-result__arrive")).toContainText("–");
  await expect(live.getByText("Live", { exact: true })).toBeVisible();
  await live.getByRole("button").click();
  await expect(live.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  await expect(live).toContainText("Walk");
  await expect(live).toContainText("Get off at");

  const scheduled = planCard(page, "SIM1");
  await expect(scheduled).toBeVisible();
  await expect(scheduled.getByText("Live", { exact: true })).toHaveCount(0);
  await scheduled.getByRole("button").click();
  await expect(scheduled).toContainText("Scheduled");
});

test("loading skeletons, retry, and no-route states follow the planner flow", async ({
  page,
}) => {
  await mockNetworkMapApi(page);
  await mockPlanner(page, { delayScheduleMs: 800, scheduleStatus: 500 });
  await page.clock.setFixedTime(new Date("2027-01-05T11:55:00.000Z"));
  await page.context().setGeolocation({ latitude: 40.560594, longitude: -74.171242 });
  await page.context().grantPermissions(["geolocation"]);
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Eltingville Transit Center", results: [] } }),
  );
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({
      json: { results: [{ label: "W 42 St / 8 Av", lat: 40.757575, lon: -73.990464 }] },
    }),
  );
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [] } }),
  );
  await page.goto("/plan");
  await page.getByLabel("To", { exact: true }).fill("Midtown");
  await page.getByRole("option", { name: /W 42 St/i }).click();
  const results = page.locator(".plan-results");
  await expect(results).toHaveAttribute("aria-busy", "true");
  await expect(results.locator(".plan-result__hit--skeleton")).toHaveCount(2);
  await expect(page.getByText("Couldn’t plan this trip.")).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toHaveClass(/ui-btn--primary/);

  await page.unroute("**/data/transit-net.json");
  await mockPlanner(page);
  await retry.click();
  await expect(page.locator("article.plan-result").first()).toBeVisible();

  await page.getByLabel("To", { exact: true }).fill("Tottenville");
  await page.unroute("**/api/geocode?*");
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({
      json: { results: [{ label: "Tottenville", lat: 40.502981, lon: -74.25147 }] },
    }),
  );
  await page.getByRole("option", { name: /Tottenville/i }).click();
  await expect(page.getByText("No direct SIM for this trip.")).toBeVisible();
  const change = page.getByRole("button", { name: "Change start" });
  await expect(change).toHaveClass(/ui-btn--secondary/);
  await change.click();
  await expect(page.getByLabel("From", { exact: true })).toBeFocused();
});

test("a schedule that ends before the trip date is not treated as no trips", async ({
  page,
}) => {
  await mockPlannerTrip(page);
  await page.clock.setFixedTime(new Date("2027-01-08T12:00:00.000Z"));
  await openPlannerTrip(page);
  await expect(page.getByText("Trip times are unavailable right now.", { exact: true })).toBeVisible();
  await expect(page.getByText("No direct SIM for this trip.")).toHaveCount(0);
});
