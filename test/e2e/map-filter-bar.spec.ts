import { mkdirSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

async function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): Promise<boolean> {
  return !(
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y ||
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x
  );
}

/** Every interactive control must fit inside the bar box with no clipped label. */
async function expectMapFilterBarControlsUnclipped(page: Page) {
  const bar = page.getByTestId("map-filter-bar");
  await expect(bar).toBeVisible({ timeout: 20_000 });
  const barBox = (await bar.boundingBox())!;

  const items: Locator[] = [
    bar.getByRole("button", { name: "Both", exact: true }),
    bar.getByRole("button", { name: "To Manhattan", exact: true }),
    bar.getByRole("button", { name: "To Staten Island", exact: true }),
  ];

  for (const locator of items) {
    await expect(locator).toBeVisible();
    const itemBox = (await locator.boundingBox())!;
    expect(itemBox.x).toBeGreaterThanOrEqual(barBox.x - 1);
    expect(itemBox.x + itemBox.width).toBeLessThanOrEqual(barBox.x + barBox.width + 1);
    expect(itemBox.y).toBeGreaterThanOrEqual(barBox.y - 1);
    expect(itemBox.y + itemBox.height).toBeLessThanOrEqual(barBox.y + barBox.height + 1);
    expect(await locator.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
}

async function expectNoOverlap(page: Page, barSel: string, otherSel: string, label: string) {
  const barLoc = page.locator(barSel);
  const otherLoc = page.locator(otherSel).first();
  await expect(barLoc).toBeVisible();
  await expect(otherLoc).toBeVisible();
  const bar = (await barLoc.boundingBox())!;
  const other = (await otherLoc.boundingBox())!;
  expect(bar, `${barSel} missing layout box`).not.toBeNull();
  expect(other, `${otherSel} missing layout box`).not.toBeNull();
  expect(await rectsOverlap(bar, other), `map filter bar overlaps ${label}`).toBe(false);
}

const VEHICLES = {
  asOf: new Date().toISOString(),
  fetchedAt: new Date().toISOString(),
  source: "fixture",
  routes: ["SIM22"],
  vehicles: [{ id: "bus-22", route: "SIM22", lat: 40.58, lon: -74.15, directionId: 0 }],
};

test.describe("map filter bar", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: VEHICLES }));
    await page.route("**/api/routes/active*", (route) =>
      route.fulfill({ json: { asOf: new Date().toISOString(), windowMinutes: 30, routes: [] } }),
    );
  });

  test("375×812 shows every direction without horizontal clipping", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expectMapFilterBarControlsUnclipped(page);
    const barBox = (await page.getByTestId("map-filter-bar").boundingBox())!;
    expect(barBox.width).toBeGreaterThanOrEqual(375 - 12 - 16 - 36 - 8 - 2);
  });

  test("exactly one direction is lit, starting with both", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const bar = page.getByTestId("map-filter-bar");
    await expect(bar).toBeVisible({ timeout: 20_000 });
    const lit = bar.locator('[aria-pressed="true"]');
    const stored = () =>
      page.evaluate(() => localStorage.getItem("statentransit.travelDirectionFilter"));

    await expect(lit).toHaveText(["Both"]);
    await bar.getByRole("button", { name: "To Manhattan", exact: true }).click();
    await expect(lit).toHaveText(["To Manhattan"]);
    expect(await stored()).toBe("to_manhattan");

    await bar.getByRole("button", { name: "To Staten Island", exact: true }).click();
    await expect(lit).toHaveText(["To Staten Island"]);

    await bar.getByRole("button", { name: "Both", exact: true }).click();
    await expect(lit).toHaveText(["Both"]);
    expect(await stored()).toBe("all");
  });

  test("bus and idle-line switches live with the lines, not on the map", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.locator("#layers-toggle").click();
    const panel = page.getByRole("group", { name: "Choose lines" });
    await expect(page.getByTestId("map-filter-bar").getByRole("switch")).toHaveCount(0);
    await expect(panel.getByRole("switch", { name: "Show buses" })).toBeVisible();
    await expect(panel.getByRole("switch", { name: "Show lines not running now" })).toBeVisible();
  });
});

for (const viewport of [
  { width: 375, height: 812 },
  { width: 390, height: 844 },
] as const) {
  test.describe(`map filter bar layout ${viewport.width}×${viewport.height}`, () => {
  test.use({ viewport, isMobile: true, hasTouch: true });

  test("clears status, attribution, and location menu", async ({ page }) => {
    let vehicleRequests = 0;
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
    await page.route("**/api/vehicles", (route) => {
      vehicleRequests++;
      return route.fulfill({
        json: { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" },
      });
    });
    await page.route("**/api/routes/active*", (route) =>
      route.fulfill({ json: { asOf: new Date().toISOString(), windowMinutes: 30, routes: [] } }),
    );
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: 40.6149,
          lon: -74.1345,
          at: new Date().toISOString(),
          source: "gps",
        }),
      );
    });
    await page.goto("/");
    await expect(page.getByTestId("map-filter-bar")).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => vehicleRequests).toBeGreaterThanOrEqual(2);
    const status = page.locator(".shell-map__status");
    await expect(status).toContainText("Buses aren't on the map yet.", { timeout: 20_000 });

    await expectNoOverlap(page, "#map-filter-bar", ".shell-map__status", "status chip");
    await expectNoOverlap(
      page,
      "#map-filter-bar",
      ".maplibregl-ctrl-attrib-button",
      "attribution",
    );

    const locate = page
      .locator(".where-to-row__tools")
      .getByRole("button", { name: "Location options" });
    await locate.click();
    await expect(page.locator("#location-menu")).toBeVisible();
    await expectNoOverlap(page, "#location-menu", "#map-filter-bar", "map filter bar");

    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/map-filter-bar-mobile-${viewport.width}x${viewport.height}.png`,
    });
  });
  });
}

test.describe("map filter bar layout desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("1280×800 screenshot and no attribution overlap", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
    await page.route("**/api/vehicles", (r) => r.fulfill({ json: VEHICLES }));
    await page.goto("/");
    await expect(page.getByTestId("map-filter-bar")).toBeVisible({ timeout: 20_000 });
    await expectMapFilterBarControlsUnclipped(page);
    await expectNoOverlap(
      page,
      "#map-filter-bar",
      ".maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib",
      "attribution strip",
    );
    // In the corner, level with the bar.
    const credit = (await page.locator(".maplibregl-ctrl-attrib").boundingBox())!;
    expect(1280 - (credit.x + credit.width)).toBeLessThanOrEqual(16);
    expect(800 - (credit.y + credit.height)).toBeLessThanOrEqual(16);
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({ path: `${ARTIFACT_DIR}/map-filter-bar-desktop-1280x800.png` });
  });
});