import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI = { lat: 40.6149, lon: -74.1345 };

async function open(page: import("@playwright/test").Page) {
  await page.addInitScript((loc) => {
    localStorage.setItem("st.favoriteRoutes", JSON.stringify(["SIM8"]));
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...loc, at: new Date().toISOString(), source: "gps" }),
    );
  }, SI);
  await mockNetworkMapApi(page);
  await mockGtfsGeoNearbyStops(page, [
    { stopId: "200535", name: "VICTORY BLVD/MOUNTAINVIEW AV", lat: SI.lat, lon: SI.lon },
  ]);
  await page.goto("/");
  await expect(page.locator(".map-controls")).toBeVisible();
}

test.describe("mobile", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("locate is first, then favorites, then layers", async ({ page }) => {
    await open(page);
    const labels = await page
      .locator(".map-controls .map-controls__btn:visible")
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    expect(labels).toEqual(["Show only my favorite lines"]);
  });

  test("attribution (i) has no block behind it and lines up with the control column", async ({
    page,
  }) => {
    await open(page);
    const button = page.locator(".maplibregl-ctrl-attrib-button");
    await expect(button).toBeVisible();
    const bg = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    const shadow = await button.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(shadow).toBe("none");

    const attrib = (await page.locator(".maplibregl-ctrl-attrib").boundingBox())!;
    const column = (await page.getByRole("button", { name: "Show only my favorite lines" }).boundingBox())!;
    expect(Math.abs(attrib.x + attrib.width - (column.x + column.width))).toBeLessThanOrEqual(1);
  });
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("locate, then zoom, then favorites, then layers", async ({ page }) => {
    await open(page);
    const labels = await page
      .locator(".map-controls .map-controls__btn:visible")
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    expect(labels).toEqual(["Zoom in", "Zoom out", "Show only my favorite lines", "Highlight lines"]);
    await expect(
      page
        .locator(".where-to-row__tools")
        .getByRole("button", { name: "Location options" }),
    ).toBeVisible();
  });
});
