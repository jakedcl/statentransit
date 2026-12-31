import { expect, test, type Page } from "@playwright/test";
import {
  ELTINGVILLE,
  MIDTOWN,
  mockPlannerTrip,
  openPlannerTrip,
} from "./helpers/mock-planner";

const PLAN = `/plan?from=${ELTINGVILLE.lat},${ELTINGVILLE.lon},${encodeURIComponent(ELTINGVILLE.label)}&to=${MIDTOWN.lat},${MIDTOWN.lon},${encodeURIComponent(MIDTOWN.label)}`;

async function mockPlanClock(page: Page) {
  await mockPlannerTrip(page, { eveningTrip: true });
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        fixtureMode: false,
        scheduleReliable: true,
        scheduleCoverageStart: "20270105",
        scheduleCoverageEnd: "20270106",
      },
    }),
  );
}

function liveRequests(page: Page) {
  const urls: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/api/stops/monitoring") || url.includes("/vehicles")) urls.push(url);
  });
  return urls;
}

async function chooseLeaveTime(page: Page, day: string, time: string) {
  await page.getByRole("button", { name: "Change time" }).click();
  const picker = page.getByRole("dialog", { name: "Change time" });
  await expect(picker).toBeVisible();
  await picker.getByLabel("Date", { exact: true }).fill(day);
  await picker.getByLabel("Time", { exact: true }).fill(time);
  await picker.getByRole("button", { name: "Show trips" }).click();
  await expect(picker).toHaveCount(0);
}

test("5 PM tomorrow is schedule-only and Leave now returns to live", async ({ page }) => {
  await mockPlanClock(page);
  const live = liveRequests(page);
  await openPlannerTrip(page);
  await expect(page.getByText("Leaving now")).toBeVisible();
  await expect(page.locator("article.plan-result").first()).toBeVisible();

  live.length = 0;
  await chooseLeaveTime(page, "2027-01-06", "17:00");
  await expect(page.getByText("Leaving Wed 5:00 PM")).toBeVisible();
  await expect(page.getByRole("button", { name: "Leave now" })).toBeVisible();
  await expect(page).toHaveURL(/at=2027-01-06T17%3A00/);
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await expect(page.locator(".plan-result__live-dot")).toHaveCount(0);
  await expect(page.getByText("Live", { exact: true })).toHaveCount(0);
  await expect(page.getByText("No buses on the way yet")).toHaveCount(0);
  await expect(page.locator(".map-trip-bus-empty")).toHaveCount(0);
  expect(live).toEqual([]);

  const monitoring = page.waitForRequest("**/api/stops/monitoring?*");
  await page.getByRole("button", { name: "Leave now" }).click();
  await monitoring;
  await expect(page.getByText("Leaving now")).toBeVisible();
  await expect(page).not.toHaveURL(/at=/);
  await expect(page.locator("article.plan-result").first()).toBeVisible();
});

test("a past or out-of-range time falls back to leaving now", async ({ page }) => {
  await mockPlanClock(page);
  await page.goto(`${PLAN}&at=2027-01-05T05:00`);
  await expect(page.getByText("That time has passed. Showing trips for now.")).toBeVisible();
  await expect(page.getByText("Leaving now")).toBeVisible();
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await expect(page).not.toHaveURL(/at=/);

  await page.goto(`${PLAN}&at=2027-01-08T17:00`);
  await expect(page.getByText("That time is outside the schedule. Showing trips for now.")).toBeVisible();
  await expect(page.getByText("Leaving now")).toBeVisible();
  await expect(page).not.toHaveURL(/at=/);
});

test("not running offers the next service", async ({ page }) => {
  await mockPlanClock(page);
  await page.goto(`${PLAN}&at=2027-01-05T23:30`);
  await expect(page.getByText("Leaving Tue 11:30 PM")).toBeVisible();
  const next = page.getByRole("button", { name: "Show next trips" });
  await expect(next).toBeVisible();
  await next.click();
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await expect(page).toHaveURL(/at=/);
  await expect(page.getByText("Leaving now")).toHaveCount(0);
});

test.describe("New York time in another zone", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("5 PM tomorrow stays 5 PM in New York", async ({ page }) => {
    await mockPlanClock(page);
    await page.goto(`${PLAN}&at=2027-01-06T17:00`);
    await expect(page.getByText("Leaving Wed 5:00 PM")).toBeVisible();
    await expect(page).toHaveURL(/at=2027-01-06T17%3A00/);
    await expect(page.locator("article.plan-result").first()).toBeVisible();
    await expect(page.locator(".plan-result__live-dot")).toHaveCount(0);
    await expect(page.getByText("No buses on the way yet")).toHaveCount(0);
  });
});
