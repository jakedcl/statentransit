import { expect, test } from "@playwright/test";
import { MOCK_NETWORK_MAP } from "./network-map-fixtures";
import { tapMapStop } from "./map-stop-tap";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test("a Willowbrook stop opens its view from the map and the map press closes it", async ({ page }) => {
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

  // A pick navigates: the merged cluster opens as a stop view listing both ids.
  await tapMapStop(page, 40.60887, -74.153);
  await expect(page).toHaveURL(/\/stop\/200535\?stops=200535,200536$/);
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(page.locator(".network-map-host .scene-stop-marker")).toBeAttached();

  // Back arrow returns to the map-only home view (no in-app history on a deep link: falls back to /).
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/(\?zoom=14)?$/);

  await tapMapStop(page, 40.60887, -74.153);
  await expect(page).toHaveURL(/\/stop\/200535/);
  // Tapping empty map on a detail view goes home.
  await map.evaluate((el) => {
    const host = el as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };
    const m = host.__maplibreMap;
    if (!m) throw new Error("no map");
    // The camera follows the picked stop, so press well away from it.
    const point = new (m.project(m.getCenter()).constructor as new (x: number, y: number) => import("maplibre-gl").Point)(30, 110);
    const lngLat = m.unproject(point);
    m.fire("click", {
      point,
      lngLat,
      features: [],
      originalEvent: new MouseEvent("click"),
    });
  });
  await expect(page).toHaveURL(/\/$/);
});
