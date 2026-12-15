import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI = { lat: 40.6149, lon: -74.1345 };

async function openHome(page: import("@playwright/test").Page) {
  await mockNetworkMapApi(page);
  await page.addInitScript((loc) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...loc, at: new Date().toISOString() }),
    );
  }, SI);
  await mockGtfsGeoNearbyStops(page, [
    { stopId: "200535", name: "Victory Blvd / Manor Rd", lat: SI.lat, lon: SI.lon },
  ]);
  await page.goto("/");
  await page.waitForSelector(".where-to-row--home");
}

test.describe("mobile search bar width", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("home where-to grows across the row beside map shortcuts", async ({ page }) => {
    await openHome(page);
    const row = page.locator(".where-to-row--home");
    const search = page.locator("#where-to .search-field");
    const tools = page.locator(".where-to-row__tools");

    const rowBox = await row.boundingBox();
    const searchBox = await search.boundingBox();
    const toolsBox = await tools.boundingBox();
    expect(rowBox).not.toBeNull();
    expect(searchBox).not.toBeNull();
    expect(toolsBox).not.toBeNull();

    expect(searchBox!.x).toBeCloseTo(rowBox!.x, 0);
    expect(toolsBox!.x + toolsBox!.width).toBeCloseTo(rowBox!.x + rowBox!.width, 0);
    expect(searchBox!.width).toBeGreaterThan(200);
  });

  test("planner from and to fields share the same width", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.goto("/plan?to=1");
    await page.waitForSelector("#trip-end");

    const fromField = page.locator(".plan-field-from .search-field");
    const toField = page.locator(".plan-field-to .search-field");
    const fromBox = await fromField.boundingBox();
    const toBox = await toField.boundingBox();
    expect(fromBox).not.toBeNull();
    expect(toBox).not.toBeNull();

    expect(fromBox!.width).toBeCloseTo(toBox!.width, 0);
    expect(fromBox!.x + fromBox!.width).toBeCloseTo(toBox!.x + toBox!.width, 0);
  });
});

test.describe("desktop home search bar width", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("where-to spans the sidebar beside location control", async ({ page }) => {
    await openHome(page);
    const row = page.locator(".where-to-row--home");
    const search = page.locator("#where-to .search-field");
    const locate = page.locator(".where-to-row__tools").getByRole("button", {
      name: "Location options",
    });

    const rowBox = await row.boundingBox();
    const searchBox = await search.boundingBox();
    const locateBox = await locate.boundingBox();
    expect(rowBox!.width).toBeGreaterThan(300);
    expect(searchBox!.x).toBeCloseTo(rowBox!.x, 0);
    expect(locateBox!.x + locateBox!.width).toBeCloseTo(rowBox!.x + rowBox!.width, 0);
    expect(searchBox!.width).toBeGreaterThan(rowBox!.width * 0.55);
  });
});