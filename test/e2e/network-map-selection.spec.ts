import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { waitForMapSettled, waitForNetworkMapLines } from "./helpers/network-map-ready";
import { fireMapClickAt } from "./helpers/map-click";
import {
  jumpToWithMapPadding,
  waitE2eMapPaddingReady,
} from "./helpers/map-viewport-padding";
import { routeMapColor } from "../../config/route-palette";
import { inactiveRouteColor, INACTIVE_LINE_COLOR } from "../../client/lib/route-line-colors";
import { openInApp, pickDirection } from "./helpers/filters";

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

/** A SIM22-only stretch on Staten Island: no other route or any stop within 250 m. */
const SIM22_ONLY = { lat: 40.53227, lon: -74.15589 };
/** W 42nd St near 6th Ave, shared by SIM8, SIM22, SIM25, SIM26, SIM30; no stop within 80 m. */
const W42ND_SHARED = { lat: 40.75567, lon: -73.98608 };
/** Lower New York Bay: no lines, stops, or buses. */
const OPEN_WATER = { lat: 40.52, lon: -74.04 };

async function openMap(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  // Avoid a late GPS fix re-centering the map after jumpTo (home arrivals feed).
  await page.context().clearPermissions();
  await page.goto("/map");
  const host = page.locator(".network-map-host");
  await waitForNetworkMapLines(page);
  await waitE2eMapPaddingReady(page);
  return host;
}

async function jumpTo(page: Page, at: { lat: number; lon: number }, zoom: number) {
  // Let post-layout home network refits finish before moving the camera for a line tap.
  await page.waitForTimeout(700);
  await waitForMapSettled(page);
  await jumpToWithMapPadding(page, at, zoom);
  await waitForMapSettled(page);
}

async function readCamera(page: Page) {
  return page.evaluate(() => {
    const map = (document.querySelector(".network-map-host") as MapHost).__maplibreMap!;
    const c = map.getCenter();
    return { lat: c.lat, lon: c.lng, zoom: map.getZoom() };
  });
}

async function tapMapAt(page: Page, at: { lat: number; lon: number }) {
  await fireMapClickAt(page, at);
}

test.describe("network selection", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
  });

  test("dismissing a route selection restores the camera from before the route opened", async ({
    page,
  }) => {
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    await openMap(page);
    await jumpTo(page, SIM22_ONLY, 14);
    const beforeOpen = await readCamera(page);
    await tapMapAt(page, SIM22_ONLY);
    await expect(page).toHaveURL(/\/route\/SIM22$/);
    await waitForMapSettled(page);
    await tapMapAt(page, OPEN_WATER);
    await expect(page).toHaveURL(/\/$/);
    await page.waitForTimeout(800);
    const afterDismiss = await readCamera(page);
    expect(Math.abs(afterDismiss.lat - beforeOpen.lat)).toBeLessThan(0.0005);
    expect(Math.abs(afterDismiss.lon - beforeOpen.lon)).toBeLessThan(0.0005);
    expect(Math.abs(afterDismiss.zoom - beforeOpen.zoom)).toBeLessThan(0.05);
  });

  test("tapping a line opens its route view; tapping it again or empty map goes home", async ({
    page,
  }) => {
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    const host = await openMap(page);
    await expect(host).toHaveAttribute("data-selected-route", "");

    await jumpTo(page, SIM22_ONLY, 12);
    await tapMapAt(page, SIM22_ONLY);
    await expect(host).toHaveAttribute("data-selected-route", "SIM22");
    await expect(page).toHaveURL(/\/route\/SIM22$/);

    // The route view frames the whole line; come back to the same spot to tap it again.
    await jumpTo(page, SIM22_ONLY, 12);
    await tapMapAt(page, SIM22_ONLY);
    await expect(host).toHaveAttribute("data-selected-route", "");
    await expect(page).toHaveURL(/\/$/);

    await jumpTo(page, SIM22_ONLY, 12);
    await tapMapAt(page, SIM22_ONLY);
    await expect(host).toHaveAttribute("data-selected-route", "SIM22");
    await jumpTo(page, OPEN_WATER, 13);
    await tapMapAt(page, OPEN_WATER);
    await expect(host).toHaveAttribute("data-selected-route", "");
    await expect(page).toHaveURL(/\/$/);
  });

  test("tapping a shared street offers every line there; the pick opens that route", async ({ page }) => {
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    const host = await openMap(page);
    await jumpTo(page, W42ND_SHARED, 15);

    const choice = page.getByRole("group", { name: "Lines on this street" });
    for (let attempt = 0; attempt < 4; attempt++) {
      await tapMapAt(page, W42ND_SHARED);
      try {
        await expect(choice).toBeVisible({ timeout: 4_000 });
        break;
      } catch (error) {
        if (attempt === 3) throw error;
        await waitForMapSettled(page);
      }
    }
    const chips = choice.getByRole("button");
    expect(await chips.count()).toBeGreaterThan(1);
    const label = (await chips.nth(1).getAttribute("aria-label")) ?? "";
    const route = /Highlight (\S+) on the map/.exec(label)![1];
    await chips.nth(1).click();
    await expect(choice).toHaveCount(0);
    await expect(host).toHaveAttribute("data-selected-route", route);
    await expect(page).toHaveURL(new RegExp(`/route/${route}$`));
  });

  test("tapping a bus opens its route view with the bus selected; tapping it again drops the bus", async ({ page }) => {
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
    await expect(page).toHaveURL(/\/route\/SIM22\?bus=bus-22$/);

    await bus.click();
    await expect(page).toHaveURL(/\/route\/SIM22$/);
    await expect(host).toHaveAttribute("data-selected-route", "SIM22");
  });

  test("Both distinguishes one-way service and direction switches keep the other path", async ({ page }) => {
    await page.route("**/api/vehicles", r => r.fulfill({ json: { vehicles: [] } }));
    await page.route("**/api/routes/active*", r => {
      const reverse = r.request().url().includes("to_staten_island");
      const routes = reverse ? [] : ["SIM8"];
      return r.fulfill({ json: { routes, byDirection: [routes, []] } });
    });
    await openMap(page);
    const colors = () => page.evaluate(() => {
      const map = (document.querySelector(".network-map-host") as MapHost).__maplibreMap!;
      const src = map.getSource("network-lines") as import("maplibre-gl").GeoJSONSource;
      const data = src.serialize().data as GeoJSON.FeatureCollection;
      return data.features.filter(f => f.properties?.route === "SIM8")
        .sort((a,b) => a.properties?.dir - b.properties?.dir).map(f => f.properties?.lc);
    });
    const orange = routeMapColor("SIM8");
    const tint = inactiveRouteColor(orange);
    await pickDirection(page, "Both");
    await expect.poll(colors).toEqual([orange, tint]);
    await pickDirection(page, "To Manhattan");
    await expect.poll(colors).toEqual([orange, INACTIVE_LINE_COLOR]);
    await pickDirection(page, "To Staten Island");
    await expect.poll(colors).toEqual([INACTIVE_LINE_COLOR, tint]);
  });

  test("Layers keeps all routes tappable and restores picks after focus", async ({ page }) => {
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    const host = await openMap(page);
    await page.getByRole("button", { name: "Highlight lines" }).click();
    const panel = page.getByRole("group", { name: "Highlight lines" });
    await panel.getByRole("button", { name: "SIM8", exact: true }).click();
    await expect(host).toHaveAttribute("data-line-filter", "SIM8");
    const highlighted = () =>
      page.evaluate(() => {
        const map = (document.querySelector(".network-map-host") as MapHost).__maplibreMap!;
        const src = map.getSource("network-lines") as unknown as {
          serialize: () => { data: { features: { properties?: { route?: string; lc?: string } }[] } };
        };
        const lines = src.serialize().data.features;
        if (new Set(lines.map(f => f.properties?.route)).size < 20) return [];
        return [...new Set(lines.filter(f => f.properties?.lc !== "#bcc7d8").map(f => f.properties?.route))].sort();
      });
    await expect.poll(highlighted).toEqual(["SIM8"]);

    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await openInApp(page, "/route/SIM22");
    await expect(host).toHaveAttribute("data-selected-route", "SIM22", { timeout: 20_000 });
    await expect(host).toHaveAttribute("data-line-filter", "SIM8,SIM22");
    await expect.poll(highlighted).toEqual(["SIM22", "SIM8"]);
    await openInApp(page, "/");
    await expect.poll(highlighted).toEqual(["SIM8"]);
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
