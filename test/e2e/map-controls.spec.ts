import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

test.describe("map controls column", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
  });

  test("brand title is a pill over the map on home, same as on other pages", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const brand = page.locator(".home-sheet-brand");
    await expect(brand).toBeVisible();
    const style = await brand.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, shadow: cs.boxShadow, radius: parseFloat(cs.borderTopLeftRadius) };
    });
    expect(style.bg).not.toBe("rgba(0, 0, 0, 0)");
    expect(style.shadow).not.toBe("none");
    expect(style.radius).toBeGreaterThan(10);

    await expect(page.locator(".floating-bar .floating-bar__brand")).toBeHidden();
    const sheetBrand = page.locator(".home-sheet-brand");
    await expect(sheetBrand).toBeVisible();
    const mapBox = await page.locator(".network-map-host").boundingBox();
    const sheetBrandBox = await sheetBrand.boundingBox();
    expect(mapBox).not.toBeNull();
    expect(sheetBrandBox).not.toBeNull();
    expect(sheetBrandBox!.y).toBeGreaterThanOrEqual(mapBox!.y + mapBox!.height * 0.4);

    await page.goto("/plan");
    const home = page.locator(".floating-bar__home");
    await expect(home).toBeVisible();
    const homeBg = await home.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(homeBg).toBe(style.bg);
  });

  test("zoom pill visible on desktop, hidden on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });

    const pill = page.getByTestId("map-zoom-pill");
    await expect(pill).toBeVisible();
    await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
    await expect(page.locator(".maplibregl-ctrl-zoom-in")).toHaveCount(0);

    await page.setViewportSize({ width: 375, height: 812 });
    await expect(pill).toBeHidden();
  });

  test("compass appears after rotate and hides after reset", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.waitForFunction(
      () =>
        Boolean(
          (document.querySelector(".network-map-host") as MapHost | null)?.__maplibreMap
            ?.loaded(),
        ),
      { timeout: 20_000 },
    );

    const compass = page.getByRole("button", { name: "Reset map to north" });
    await expect(compass).toHaveCount(0);

    await page.evaluate(() => {
      const map = (document.querySelector(".network-map-host") as MapHost).__maplibreMap!;
      map.rotateTo(48, { duration: 0 });
    });
    await expect(compass).toBeVisible();

    await compass.click();
    await expect
      .poll(() => compass.count())
      .toBe(0);
  });

  test("home sheet chrome keeps location and layers beside search at every snap", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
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
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    const sheet = page.locator(".sheet");
    const favorites = page.getByRole("button", { name: "Favorites mode", exact: true });
    const location = page.getByTestId("home-location-control").getByRole("button", {
      name: "Location options",
    });
    const layers = page.locator(".where-to-row__tools").getByRole("button", {
      name: "Map layers",
      exact: true,
    });

    await expect(location).toBeVisible();
    await expect(layers).toBeVisible();
    await expect(favorites).toBeVisible();

    await page.getByRole("button", { name: /Resize panel/ }).click();
    await expect(sheet).toHaveAttribute("data-snap", "full");
    await expect(location).toBeVisible();
    await expect(layers).toBeVisible();
    await expect(favorites).toBeHidden();
    await expect(page.locator(".map-controls #layers-toggle")).toHaveCount(0);
  });
});
