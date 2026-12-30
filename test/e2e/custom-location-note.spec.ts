import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

/** Custom pin at downtown-ish coords so Nearby loads SIM stops in fixture mode. */
const CUSTOM_DOWNTOWN = { lat: 40.7132, lon: -74.0089 };

async function seedCustom(page: Page) {
  await page.addInitScript((point) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: point.lat,
        lon: point.lon,
        at: new Date().toISOString(),
        source: "custom",
      }),
    );
  }, CUSTOM_DOWNTOWN);
  await mockNetworkMapApi(page);
  await page.goto("/");
  await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({ timeout: 20_000 });
}

test.describe("custom location header label (mobile)", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("label in Nearby header, no banner card", async ({ page }) => {
    await seedCustom(page);
    await expect(page.locator(".where-to-location-mode")).toHaveCount(0);
    await expect(page.locator(".locate-dock__custom")).toHaveCount(0);
    await expect(page.getByTestId("hub-note")).toHaveCount(0);
    const label = page.getByTestId("nearby-stops-location");
    await expect(label).toBeVisible();
    await expect(label).toContainText(/^Near /);
    const head = page.locator(".nearby-stops__head");
    const refresh = head.getByRole("button", { name: "Refresh arrivals" });
    await expect(refresh).toBeVisible();
    const headBox = await head.boundingBox();
    const labelBox = await label.boundingBox();
    const refreshBox = await refresh.boundingBox();
    expect(headBox).not.toBeNull();
    expect(labelBox).not.toBeNull();
    expect(refreshBox).not.toBeNull();
    expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(refreshBox!.x + 2);
    await label.click();
    await expect(page.getByRole("menuitem", { name: "Use my location" })).toBeVisible();
  });
});

test.describe("custom location header label (desktop)", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false });

  test("label visible with aligned chrome tools", async ({ page }) => {
    await seedCustom(page);
    await expect(page.locator(".where-to-location-mode")).toHaveCount(0);
    await expect(page.getByTestId("hub-note")).toHaveCount(0);
    await expect(page.getByTestId("nearby-stops-location")).toBeVisible();
    const bar = page.locator(".where-to-row--home");
    const search = bar.locator(".search-field");
    const locate = bar.getByRole("button", { name: "Location options" });
    const [searchBox, locateBox] = await Promise.all([search.boundingBox(), locate.boundingBox()]);
    expect(searchBox).not.toBeNull();
    expect(locateBox).not.toBeNull();
    expect(Math.abs(searchBox!.y - locateBox!.y)).toBeLessThan(8);
  });
});