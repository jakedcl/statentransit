import { test, expect } from "@playwright/test";
import { expectFgDiffersFromBg } from "./link-contrast";
import {
  MOCK_NETWORK_MAP,
  MOCK_NETWORK_VEHICLES_EMPTY,
} from "./network-map-fixtures";

async function assertNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

async function mockArrivalsApis(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6149,
        lon: -74.1345,
        at: new Date().toISOString(),
      }),
    );
  });
  await page.route("**/api/stops/nearby*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        commute: "to_city",
        stops: [
          {
            stopId: "200535",
            name: "Victory Blvd / Mountainview Ave",
            lat: 40.615,
            lon: -74.135,
            walkMinutes: 3,
            distanceMeters: 80,
            directionLabel: "To Manhattan",
          },
        ],
      }),
    }),
  );
  await page.route("**/api/stops/*/monitoring", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        stopCode: "200535",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        arrivals: [],
        alerts: [],
      }),
    }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(MOCK_NETWORK_VEHICLES_EMPTY),
    }),
  );
}

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
] as const) {
  test(`home has no horizontal overflow at ${size.width}px`, async ({
    page,
  }) => {
    await mockArrivalsApis(page);
    await page.setViewportSize(size);
    await page.goto("/");
    await page.waitForSelector(".where-to-bar");
    await assertNoHorizontalOverflow(page);
  });

  test(`route page has no horizontal overflow at ${size.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto("/route/SIM3C");
    await page.waitForSelector(".route-page-header");
    await assertNoHorizontalOverflow(page);
  });

  test(`trip planner has no horizontal overflow at ${size.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto("/plan");
    await page.waitForSelector(".trip-planner-title");
    await assertNoHorizontalOverflow(page);
  });

  test(`network map has no horizontal overflow at ${size.width}px`, async ({
    page,
  }) => {
    await page.route("**/api/network/map", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_NETWORK_MAP),
      }),
    );
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_NETWORK_VEHICLES_EMPTY),
      }),
    );
    await page.setViewportSize(size);
    await page.goto("/map");
    await page.waitForSelector(".network-map-host");
    await assertNoHorizontalOverflow(page);
  });
}

test("header nav links have distinct text and background on active pill", async ({
  page,
}) => {
  await mockArrivalsApis(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForSelector(".nav-pill--active");
  await expectFgDiffersFromBg(page, ".nav-pill--active");
});

test("header nav marks the active page", async ({ page }) => {
  await mockArrivalsApis(page);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/");
  const arrivals = page.locator("a.nav-pill[href='/']");
  const plan = page.locator("a.nav-pill[href='/plan']");
  await expect(arrivals).toHaveAttribute("aria-current", "page");
  await expect(plan).not.toHaveAttribute("aria-current", "page");

  const activeBg = await arrivals.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  const inactiveBg = await plan.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  expect(activeBg).not.toBe(inactiveBg);

  await page.goto("/plan");
  await expect(plan).toHaveAttribute("aria-current", "page");
  await expect(arrivals).not.toHaveAttribute("aria-current", "page");
});