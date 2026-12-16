import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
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

  test("375×812 shows all four controls without horizontal clipping", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const bar = page.getByTestId("map-filter-bar");
    await expect(bar).toBeVisible({ timeout: 20_000 });
    const barBox = (await bar.boundingBox())!;
    const controls = [
      bar.getByRole("switch", { name: "Hide buses" }),
      bar.getByRole("switch", { name: "Show inactive lines" }),
      bar.getByRole("button", { name: "To Manhattan", exact: true }),
      bar.getByRole("button", { name: "To Staten Island", exact: true }),
    ];
    for (const el of controls) {
      await expect(el).toBeVisible();
      const box = (await el.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(barBox.x - 1);
      expect(box.x + box.width).toBeLessThanOrEqual(barBox.x + barBox.width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(barBox.y + barBox.height + 1);
    }
    const inactiveLabel = page
      .getByTestId("map-filter-bar")
      .getByRole("switch", { name: "Show inactive lines" })
      .locator(".map-filter-toggle__label");
    await expect(inactiveLabel).toHaveText("Show inactive lines");
    const notTruncated = await inactiveLabel.evaluate(
      (el) => el.scrollWidth <= el.clientWidth + 1 && el.textContent === "Show inactive lines",
    );
    expect(notTruncated).toBe(true);
    expect(barBox.width).toBeGreaterThanOrEqual(375 - 12 - 16 - 36 - 8 - 2);
  });

  test("direction pills are mutually exclusive and clear to all", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(page.getByTestId("map-filter-bar")).toBeVisible({ timeout: 20_000 });
    const manhattan = page.getByRole("button", { name: "To Manhattan", exact: true });
    const statenIsland = page.getByRole("button", { name: "To Staten Island", exact: true });
    await expect(page.getByRole("button", { name: "All", exact: true })).toHaveCount(0);

    await expect(manhattan).toHaveAttribute("aria-pressed", "false");
    await expect(statenIsland).toHaveAttribute("aria-pressed", "false");

    await manhattan.click();
    await expect(manhattan).toHaveAttribute("aria-pressed", "true");
    await expect(statenIsland).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => localStorage.getItem("statentransit.travelDirectionFilter"))).toBe(
      "to_manhattan",
    );

    await statenIsland.click();
    await expect(manhattan).toHaveAttribute("aria-pressed", "false");
    await expect(statenIsland).toHaveAttribute("aria-pressed", "true");

    await statenIsland.click();
    await expect(manhattan).toHaveAttribute("aria-pressed", "false");
    await expect(statenIsland).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => localStorage.getItem("statentransit.travelDirectionFilter"))).toBe(
      "all",
    );
  });

  test("layers panel has SIM lines only", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.locator("#layers-toggle").click();
    const panel = page.getByRole("group", { name: "Map layers" });
    await expect(panel.getByRole("switch", { name: "Hide buses" })).toHaveCount(0);
    await expect(panel.getByRole("switch", { name: "Show inactive lines" })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "To Manhattan", exact: true })).toHaveCount(0);
    await expect(panel.getByRole("heading", { name: "SIM lines" })).toBeVisible();
  });
});

test.describe("map filter bar layout", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("375×812 clears status, attribution, and location menu", async ({ page }) => {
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
    await page.screenshot({ path: `${ARTIFACT_DIR}/map-filter-bar-mobile-375x812.png` });
  });
});

test.describe("map filter bar layout desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("1280×800 screenshot and no attribution overlap", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
    await page.route("**/api/vehicles", (r) => r.fulfill({ json: VEHICLES }));
    await page.goto("/");
    await expect(page.getByTestId("map-filter-bar")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".map-filter-bar__panel--single")).toBeVisible();
    const bar = page.getByTestId("map-filter-bar");
    const inactiveLabel = bar
      .getByRole("switch", { name: "Show inactive lines" })
      .locator(".map-filter-toggle__label");
    await expect(inactiveLabel).toHaveText("Show inactive lines");
    expect(
      await inactiveLabel.evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1 && el.textContent === "Show inactive lines",
      ),
    ).toBe(true);
    await expectNoOverlap(
      page,
      "#map-filter-bar",
      ".maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib",
      "attribution strip",
    );
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({ path: `${ARTIFACT_DIR}/map-filter-bar-desktop-1280x800.png` });
  });
});