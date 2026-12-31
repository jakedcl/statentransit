import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi, stubLiveBoardVehicles } from "./helpers/mock-network-map-api";
import { directionButton } from "./helpers/filters";

const ARTIFACT_DIR = process.env.ARTIFACT_DIR ?? "test-results";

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

/** One compact, finger-sized button that holds its own drawing. */
async function expectDirectionButtonFits(page: Page) {
  const button = directionButton(page);
  await expect(button).toBeVisible({ timeout: 20_000 });
  const box = (await button.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeLessThanOrEqual(110);
  expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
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

  test("one small button at 375×812", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expectDirectionButtonFits(page);
    await expect(page.getByTestId("map-filter-bar").getByRole("button")).toHaveCount(1);
  });

  test("tapping steps both ways, to Manhattan, to Staten Island", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const button = directionButton(page);
    await expect(button).toHaveAccessibleName("Travel direction: Both", { timeout: 20_000 });
    await button.click();
    await expect(button).toHaveAccessibleName("Travel direction: To Manhattan");
    await button.click();
    await expect(button).toHaveAccessibleName("Travel direction: To Staten Island");
    await button.click();
    await expect(button).toHaveAccessibleName("Travel direction: Both");
  });

  test("bus and idle-line switches live with the lines, not on the map", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.locator("#layers-toggle").click();
    const panel = page.getByRole("group", { name: "Highlight lines" });
    await expect(page.getByTestId("map-filter-bar").getByRole("switch")).toHaveCount(0);
    await expect(panel.getByRole("switch", { name: "Show buses", exact: true })).toBeVisible();
    await expect(panel.getByRole("switch", { name: "Show all route colors" })).toBeVisible();
  });
});

for (const viewport of [
  { width: 375, height: 812 },
  { width: 390, height: 844 },
] as const) {
  test.describe(`map filter bar layout ${viewport.width}×${viewport.height}`, () => {
  test.use({ viewport, isMobile: true, hasTouch: true });

  test("clears status, attribution, and location menu", async ({ page }) => {
    await mockNetworkMapApi(page);
    const vehicles = await stubLiveBoardVehicles(page, {
      feedStatus: "operator_failed",
      error: "feed_unavailable",
      vehicles: [],
    });
    await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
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
    await expect.poll(() => vehicles.requests).toBeGreaterThanOrEqual(1);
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
    await expectDirectionButtonFits(page);
    await expectNoOverlap(
      page,
      "#map-filter-bar",
      ".maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib",
      "attribution strip",
    );
    // The button is in the map's top-left corner, beside the panel and level with the controls.
    const bar = (await page.locator("#map-filter-bar").boundingBox())!;
    const panel = (await page.locator(".sheet").boundingBox())!;
    const controls = (await page.locator("[data-map-controls]").boundingBox())!;
    expect(bar.x - (panel.x + panel.width)).toBeGreaterThanOrEqual(0);
    expect(bar.x - (panel.x + panel.width)).toBeLessThanOrEqual(24);
    expect(Math.abs(bar.y - controls.y)).toBeLessThanOrEqual(2);
    // The map credit stays in the bottom-right corner.
    const credit = (await page.locator(".maplibregl-ctrl-attrib").boundingBox())!;
    expect(1280 - (credit.x + credit.width)).toBeLessThanOrEqual(16);
    expect(800 - (credit.y + credit.height)).toBeLessThanOrEqual(16);
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({ path: `${ARTIFACT_DIR}/map-filter-bar-desktop-1280x800.png` });
  });
});