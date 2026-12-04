import { expect, test } from "@playwright/test";
import { MOCK_NETWORK_MAP } from "./network-map-fixtures";
import { tapMapStop } from "./map-stop-tap";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test("a Willowbrook stop can be opened and dismissed from the map", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(
    page,
    JSON.stringify({
      ...MOCK_NETWORK_MAP,
      stops: {
        "200535": ["VICTORY BLVD/WILLOWBROOK PK", 40.6087, -74.153],
        "200536": ["VICTORY BLVD / WILLOWBROOK PARK", 40.60904, -74.153],
      },
      routes: {
        SIM3: { directions: [{ directionId: 0, shapeRef: "sim3c0", stopIds: ["200535"] }] },
        SIM3C: { directions: [{ directionId: 0, shapeRef: "sim3c0", stopIds: ["200536"] }] },
      },
    }),
  );
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
  await page.route("**/api/stops/*/monitoring", (route) => route.fulfill({
    json: { arrivals: [], alerts: [] },
  }));

  await page.goto("/map?zoom=14");
  const map = page.getByRole("application", { name: "SIM express network map" });
  await expect(map).toHaveAttribute("data-map-lines", "maplibre");
  await expect(map.locator(".maplibregl-canvas")).toBeAttached();
  await expect(map).toHaveAttribute("data-map-zoom", "14", { timeout: 15_000 });

  await tapMapStop(page, 40.60887, -74.153);
  const card = page.locator(".map-card");
  await expect(card).toBeVisible();
  await expect(card.getByRole("heading")).toHaveText("Victory Blvd / Willowbrook Pk");

  await card.evaluate((el) => (el as HTMLElement).focus());
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0, { timeout: 10_000 });

  await tapMapStop(page, 40.60887, -74.153);
  await expect(card).toBeVisible();
  await map.evaluate((el) => {
    const host = el as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };
    const m = host.__maplibreMap;
    if (!m) throw new Error("no map");
    const center = m.getCenter();
    const point = m.project(center);
    m.fire("click", {
      point,
      lngLat: center,
      features: [],
      originalEvent: new MouseEvent("click"),
    });
  });
  await expect(card).toHaveCount(0);
});