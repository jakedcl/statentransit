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

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
] as const) {
  test(`home has no horizontal overflow at ${size.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    await page.evaluate(() =>
      localStorage.setItem("statentransit.commuteDirection", "to_city"),
    );
    await page.reload();
    await page.waitForSelector(".direction-toggle");
    const planLink = page.locator('a.plan-trip-link[href="/plan"]');
    await expect(planLink).toBeVisible();
    await expect(planLink).toContainText("Plan a trip");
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

test("header and plan CTA links have distinct text and background colors", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForSelector(".site-nav-link[href='/plan']");
  await expectFgDiffersFromBg(page, ".site-nav-link[aria-current='page']");
  await expectFgDiffersFromBg(page, "a.plan-trip-link");
});

test("header nav marks the active page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/");
  const arrivals = page.locator(".site-nav-link[href='/']");
  const plan = page.locator(".site-nav-link[href='/plan']");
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