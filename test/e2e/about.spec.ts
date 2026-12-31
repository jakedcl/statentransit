import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const HEALTH = {
  fixtureMode: false,
  scheduleReliable: true,
  scheduleCoverageEnd: "20270327",
  agencies: {
    siferry: { ok: true, builtAt: "2026-12-31T00:00:00.000Z", feedEndDate: "20280117" },
    nycferry: { ok: true, builtAt: "2026-12-31T00:00:00.000Z", feedEndDate: "20271231" },
  },
};

test.use({ viewport: { width: 390, height: 844 } });

test("about page shows coverage dates from health", async ({ page }) => {
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) => route.fulfill({ json: HEALTH }));
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: "About" })).toBeVisible();
  await expect(page.getByText("SIM: Schedule runs through March 27, 2027.")).toBeVisible();
  await expect(page.getByText("SI Ferry: Schedule runs through January 17, 2028.")).toBeVisible();
  await expect(page.getByText("NYC Ferry: Schedule runs through December 31, 2027.")).toBeVisible();
  await expect(page.getByRole("link", { name: "NYC Ferry developer terms" })).toBeVisible();
});

test("about still renders when health fails", async ({ page }) => {
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) => route.fulfill({ status: 500, body: "nope" }));
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: "About" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What SimBus covers" })).toBeVisible();
  await expect(page.getByText(/Schedule runs through/)).toHaveCount(0);
});

test("home About link opens the page without a reload", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("statentransit.userLocation"));
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) => route.fulfill({ json: HEALTH }));
  await page.goto("/");
  await page.evaluate(() => {
    (window as Window & { __aboutNav?: number }).__aboutNav = 1;
  });
  await page.locator(".home-footer").getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { name: "About" })).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { __aboutNav?: number }).__aboutNav)).toBe(1);
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { __aboutNav?: number }).__aboutNav)).toBe(1);
});
