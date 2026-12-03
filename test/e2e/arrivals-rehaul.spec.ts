import { test, expect } from "@playwright/test";

test("where-to bar opens planner with destination focused", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await contextHelper(page);
  await page.goto("/");
  await page.waitForSelector(".where-to-bar");
  await page.locator(".where-to-bar").click();
  await expect(page).toHaveURL(/\/plan\?to=1/);
  await page.waitForSelector("#trip-end");
  await expect(page).toHaveURL(/\/plan\?to=1/);
  await expect(page.locator("#trip-end")).toBeFocused();
});

test("offers a primary retry for arrivals errors and a secondary planner link when empty", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await contextHelper(page);
  await page.route("**/api/stops/nearby*", (route) => route.fulfill({
    status: 500,
    json: { error: "test failure" },
  }), { times: 1 });

  await page.goto("/");
  await expect(page.getByText("Couldn’t load arrivals.")).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toHaveClass(/ui-btn--primary/);
  await retry.click();
  await expect(page.getByText("No SIM stops within 0.5 mi.")).toBeVisible();
  const planner = page.getByRole("link", { name: "Plan a trip" });
  await expect(planner).toHaveClass(/ui-btn--secondary/);
  await expect(planner).toHaveCSS("text-decoration-line", "none");
  await expect(planner).toHaveAttribute("href", "/plan");
});

async function contextHelper(page: import("@playwright/test").Page) {
  await page.route("**/api/stops/nearby*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        commute: "to_city",
        stops: [],
      }),
    }),
  );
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
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "test",
        routes: [],
        vehicles: [],
      }),
    }),
  );
}