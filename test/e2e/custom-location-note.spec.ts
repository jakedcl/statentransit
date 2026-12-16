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

test.describe("custom location banner (mobile)", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("banner under Nearby, no caption under location button", async ({ page }) => {
    await seedCustom(page);
    await expect(page.locator(".where-to-location-mode")).toHaveCount(0);
    await expect(page.locator(".locate-dock__custom")).toHaveCount(0);
    const note = page.getByTestId("hub-note");
    await expect(note).toBeVisible();
    await expect(note).toContainText("Custom location");
    await expect(note.getByRole("button", { name: "Use my location" })).toBeVisible();
    const tools = page.locator(".where-to-row__tools");
    const locateBtn = tools.getByRole("button", { name: "Location options" });
    const locateBox = await locateBtn.boundingBox();
    const noteBox = await note.boundingBox();
    expect(locateBox).not.toBeNull();
    expect(noteBox).not.toBeNull();
    expect(noteBox!.y).toBeGreaterThan(locateBox!.y + locateBox!.height);
  });
});

test.describe("custom location banner (desktop)", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false });

  test("banner visible with aligned chrome tools", async ({ page }) => {
    await seedCustom(page);
    await expect(page.locator(".where-to-location-mode")).toHaveCount(0);
    const note = page.getByTestId("hub-note");
    await expect(note).toContainText("Custom location");
    const bar = page.locator(".where-to-row--home");
    const search = bar.locator(".search-field");
    const locate = bar.getByRole("button", { name: "Location options" });
    const [searchBox, locateBox] = await Promise.all([search.boundingBox(), locate.boundingBox()]);
    expect(searchBox).not.toBeNull();
    expect(locateBox).not.toBeNull();
    expect(Math.abs(searchBox!.y - locateBox!.y)).toBeLessThan(8);
  });
});
