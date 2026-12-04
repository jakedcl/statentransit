import { expect, test } from "@playwright/test";
import { MOCK_NETWORK_MAP } from "./network-map-fixtures";

test("a Willowbrook stop can be opened and dismissed from the map", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/network/map", (route) => route.fulfill({
    json: {
      ...MOCK_NETWORK_MAP,
      stops: {
        "200535": ["VICTORY BLVD/WILLOWBROOK PK", 40.6087, -74.153],
        "200536": ["VICTORY BLVD / WILLOWBROOK PARK", 40.60904, -74.153],
      },
      routes: {
        SIM3: { directions: [{ directionId: 0, shapeRef: "sim3c0", stopIds: ["200535"] }] },
        SIM3C: { directions: [{ directionId: 0, shapeRef: "sim3c0", stopIds: ["200536"] }] },
      },
    },
  }));
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
  await page.route("**/api/stops/*/monitoring", (route) => route.fulfill({
    json: { arrivals: [], alerts: [] },
  }));

  await page.goto("/map?zoom=14");
  const map = page.getByRole("application", { name: "SIM express network map" });
  await expect(map).toHaveClass(/leaflet-container/);
  await page.waitForSelector(".leaflet-network-lines-canvas");
  const stop = page.getByRole("button", { name: "Victory Blvd / Willowbrook Pk, SIM3, SIM3C" });
  await expect(stop).toHaveCount(1);
  await expect(stop).toHaveCSS("width", "44px");
  await expect(stop).toHaveCSS("height", "44px");
  await page.getByRole("link", { name: "Map", exact: true }).focus();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    if (await stop.evaluate((node) => node === document.activeElement)) break;
  }
  await expect(stop).toBeFocused();
  await expect(stop).toBeInViewport();
  await expect(page.getByRole("tooltip")).toHaveText("Victory Blvd / Willowbrook Pk");

  await page.keyboard.press("Enter");
  const card = page.locator(".map-card");
  await expect(card).toBeVisible();
  await expect(card.getByRole("heading")).toHaveText("Victory Blvd / Willowbrook Pk");

  await card.getByRole("button", { name: "Close selection" }).focus();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0, { timeout: 10_000 });
  await expect(stop).toBeFocused({ timeout: 10_000 });

  await page.keyboard.press("Space");
  await expect(card).toBeVisible();
  await map.click({ position: { x: 210, y: 100 } });
  await expect(card).toHaveCount(0);
});
