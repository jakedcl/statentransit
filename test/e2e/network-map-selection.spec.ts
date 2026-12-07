import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

/** A SIM22-only stretch on Staten Island: no other route or any stop within 250 m. */
const SIM22_ONLY = { lat: 40.53227, lon: -74.15589 };
/** W 42nd St near 6th Ave, shared by SIM8, SIM22, SIM25, SIM26, SIM30; no stop within 80 m. */
const W42ND_SHARED = { lat: 40.75567, lon: -73.98608 };
/** Lower New York Bay: no lines, stops, or buses. */
const OPEN_WATER = { lat: 40.52, lon: -74.04 };

async function openMap(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/map");
  const host = page.locator(".network-map-host");
  await expect(host).toHaveAttribute("data-map-lines", "maplibre", { timeout: 30_000 });
  await page.waitForFunction(() => {
    const m = (document.querySelector(".network-map-host") as MapHost)?.__maplibreMap;
    return Boolean(m?.loaded() && m.querySourceFeatures("network-lines").length > 0);
  });
  return host;
}

async function jumpTo(page: Page, at: { lat: number; lon: number }, zoom: number) {
  await page.evaluate(
    ({ lat, lon, zoom }) => {
      (document.querySelector(".network-map-host") as MapHost).__maplibreMap?.jumpTo({
        center: [lon, lat],
        zoom,
      });
    },
    { ...at, zoom },
  );
  await page.waitForFunction(() => {
    const m = (document.querySelector(".network-map-host") as MapHost)?.__maplibreMap;
    return Boolean(m?.loaded() && !m.isMoving());
  });
}

async function tapMapAt(page: Page, at: { lat: number; lon: number }) {
  const pt = await page.evaluate(({ lat, lon }) => {
    const host = document.querySelector(".network-map-host") as MapHost;
    const p = host.__maplibreMap!.project([lon, lat]);
    const box = host.getBoundingClientRect();
    return { x: box.left + p.x, y: box.top + p.y };
  }, at);
  await page.mouse.click(pt.x, pt.y);
}

test.describe("faded network selection", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
  });

  test("tapping a line highlights its route; tapping it again or empty map clears", async ({
    page,
  }) => {
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    const host = await openMap(page);
    await expect(host).toHaveAttribute("data-selected-route", "");

    await jumpTo(page, SIM22_ONLY, 12);
    await tapMapAt(page, SIM22_ONLY);
    await expect(host).toHaveAttribute("data-selected-route", "SIM22");
    await expect(page).toHaveURL(/[?&]route=SIM22/);
    await expect(page.locator(".map-sheet")).toContainText("SIM22 highlighted");

    await page.waitForTimeout(400);
    await tapMapAt(page, SIM22_ONLY);
    await expect(host).toHaveAttribute("data-selected-route", "");

    await page.waitForTimeout(400);
    await tapMapAt(page, SIM22_ONLY);
    await expect(host).toHaveAttribute("data-selected-route", "SIM22");
    await jumpTo(page, OPEN_WATER, 13);
    await tapMapAt(page, OPEN_WATER);
    await expect(host).toHaveAttribute("data-selected-route", "");
    await expect(page).not.toHaveURL(/[?&]route=/);
  });

  test("tapping a shared street cycles through the routes on it", async ({ page }) => {
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    const host = await openMap(page);
    await jumpTo(page, W42ND_SHARED, 15);

    await tapMapAt(page, W42ND_SHARED);
    await expect(host).toHaveAttribute("data-selected-route", /^SIM/);
    const first = await host.getAttribute("data-selected-route");
    await page.waitForTimeout(400);
    await tapMapAt(page, W42ND_SHARED);
    await expect(host).not.toHaveAttribute("data-selected-route", first!);
    await expect(host).toHaveAttribute("data-selected-route", /^SIM/);
  });

  test("tapping a bus highlights its route; tapping it again clears", async ({ page }) => {
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({
        json: {
          asOf: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          source: "fixture",
          routes: ["SIM22"],
          vehicles: [
            {
              route: "SIM22",
              lineRef: "MTA NYCT_SIM22",
              directionId: 0,
              direction: "Midtown",
              lat: SIM22_ONLY.lat,
              lon: SIM22_ONLY.lon,
              bearing: null,
              occupancy: null,
              id: "bus-22",
            },
          ],
        },
      }),
    );
    const host = await openMap(page);
    await jumpTo(page, SIM22_ONLY, 13);
    const bus = page.locator(".bus-marker");
    await expect(bus).toHaveCount(1);

    await bus.click();
    await expect(host).toHaveAttribute("data-selected-route", "SIM22");
    const chip = page.getByRole("button", { name: "Highlight SIM22 on the map" });
    await expect(chip).toHaveAttribute("aria-pressed", "true");

    await bus.click();
    await expect(host).toHaveAttribute("data-selected-route", "");
    await expect(chip).toHaveCount(0);
  });

  test("the legend selects one route and reselecting clears it", async ({ page }) => {
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    const host = await openMap(page);
    await page.getByRole("button", { name: "Expand panel" }).click();
    const sim8 = page.getByRole("button", { name: "Highlight SIM8 on the map" });
    const sim22 = page.getByRole("button", { name: "Highlight SIM22 on the map" });

    await sim8.click();
    await expect(host).toHaveAttribute("data-selected-route", "SIM8");
    await sim22.click();
    await expect(host).toHaveAttribute("data-selected-route", "SIM22");
    await expect(sim8).toHaveAttribute("aria-pressed", "false");
    await expect(sim8).toHaveClass(/map-legend-route--dimmed/);

    await sim22.click();
    await expect(host).toHaveAttribute("data-selected-route", "");

    await sim8.click();
    await page.getByRole("button", { name: "Show all routes" }).click();
    await expect(host).toHaveAttribute("data-selected-route", "");
  });

  test("?route= opens with that route highlighted", async ({ page }) => {
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/map?route=SIM8");
    await expect(page.locator(".network-map-host")).toHaveAttribute(
      "data-selected-route",
      "SIM8",
      { timeout: 30_000 },
    );
  });
});
