import { expect, test, type Page } from "@playwright/test";
import { FAVORITES_MODE_EMPTY_LINES } from "../../config/favorite-routes-messages.ts";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { openInApp, showFavoritesOnly } from "./helpers/filters";
import { openLayersPanel } from "./helpers/layers-panel";

const IDLE_LINE = "#bcc7d8";
const FAVORITES = ["SIM1", "SIM8", "SIM22"];

function busAt(id: string, route: string) {
  return { id, route, lat: 40.75, lon: -74.0, directionId: 0, bearing: 90 };
}

async function lineColors(page: Page) {
  return page.evaluate(() => {
    const map = (
      document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      }
    ).__maplibreMap!;
    const src = map.getSource("network-lines") as {
      serialize: () => { data: { features: { properties?: { route?: string; lc?: string } }[] } };
    };
    const byRoute: Record<string, string> = {};
    for (const f of src.serialize().data.features) {
      const route = f.properties?.route;
      if (route && f.properties?.lc) byRoute[String(route)] = String(f.properties.lc);
    }
    return byRoute;
  });
}

async function mutedStops(page: Page) {
  return page.evaluate(() => {
    const map = (
      document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      }
    ).__maplibreMap!;
    const src = map.getSource("network-stops") as {
      serialize: () => { data: { features: { properties?: { routes?: string[]; muted?: number } }[] } };
    };
    const features = src.serialize().data.features;
    return {
      total: features.length,
      muted: features.filter((f) => f.properties?.muted === 1).map((f) => f.properties?.routes ?? []),
      kept: features.filter((f) => f.properties?.muted !== 1).map((f) => f.properties?.routes ?? []),
    };
  });
}

test.describe("favorites mode on the map", () => {
  test.beforeEach(async ({ page }) => {
    // Seed once per test so reloads keep what the test changed.
    await page.addInitScript((favorites) => {
      if (sessionStorage.getItem("favorites-spec-seeded")) return;
      sessionStorage.setItem("favorites-spec-seeded", "1");
      localStorage.setItem("st.favoriteRoutes", JSON.stringify(favorites));
    }, FAVORITES);
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (r) =>
      r.fulfill({ json: { fixtureMode: false } }),
    );
    await page.route("**/api/vehicles", (r) =>
      r.fulfill({
        json: {
          asOf: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          source: "fixture",
          routes: [],
          vehicles: [
            busAt("b8", "SIM8"),
            busAt("b22", "SIM22"),
            busAt("b3c", "SIM3C"),
            busAt("b4c", "SIM4C"),
          ],
        },
      }),
    );
    // SIM1 is a favorite with no service (no bus, nothing scheduled): it must be called out,
    // not just greyed. A live bus also counts a route as running.
    await page.route("**/api/routes/active*", (r) =>
      r.fulfill({
        json: {
          asOf: new Date().toISOString(),
          windowMinutes: 30,
          routes: ["SIM8", "SIM22", "SIM3C", "SIM4C"],
        },
      }),
    );
  });

  test("map button greys non-favorite lines, stops and buses, and keeps them on the map", async ({
    page,
  }) => {
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    await expect(host).toHaveAttribute("data-active-routes", /SIM8/);
    await expect(page.locator(".bus-marker")).toHaveCount(4);
    await expect(page.locator(".bus-marker-root.bus-marker--idle")).toHaveCount(0);

    const button = page.getByRole("button", { name: "Show only my favorite lines", exact: true });
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(host).toHaveAttribute("data-favorites-filter", "SIM1,SIM22,SIM8");

    // Buses are greyed, never hidden: all four stay, the two non-favorites go idle.
    await expect(page.locator(".bus-marker")).toHaveCount(4);
    await expect(
      page.locator('.bus-marker-root.bus-marker--idle .bus-marker-disc[title="SIM3C"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('.bus-marker-root.bus-marker--idle .bus-marker-disc[title="SIM4C"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('.bus-marker-root:not(.bus-marker--idle) .bus-marker-disc[title="SIM8"]'),
    ).toHaveCount(1);

    // toPass, not poll: the map and its layers can still be loading, and reading them then throws.
    await expect(async () => {
      expect((await lineColors(page))["SIM3C"]).toBe(IDLE_LINE);
    }).toPass({ timeout: 20_000 });
    const colors = await lineColors(page);
    expect(colors["SIM8"]).not.toBe(IDLE_LINE);
    // The favorite with no service keeps a (faded) color of its own.
    expect(colors["SIM1"]).not.toBe(IDLE_LINE);

    const stops = await mutedStops(page);
    expect(stops.muted.length).toBeGreaterThan(0);
    expect(stops.kept.length).toBeGreaterThan(0);
    for (const routes of stops.muted) {
      expect(routes.some((r) => FAVORITES.includes(r))).toBe(false);
    }
    for (const routes of stops.kept) {
      expect(routes.some((r) => FAVORITES.includes(r))).toBe(true);
    }

    // The status strip lists favorites and calls out the one not running.
    const strip = page.getByTestId("favorites-strip");
    await expect(strip).toBeVisible();
    await expect(strip.locator('[data-route="SIM8"]')).toBeVisible();
    const idle = page.getByTestId("favorites-strip-idle");
    await expect(idle).toContainText("Not running");
    await expect(idle.locator('[data-route="SIM1"]')).toBeVisible();
    await expect(idle.locator('[data-route="SIM8"]')).toHaveCount(0);

    // Turning it off restores everything.
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(strip).toHaveCount(0);
    await expect(async () => {
      const after = await mutedStops(page);
      expect(after.total).toBeGreaterThan(0);
      expect(after.muted).toHaveLength(0);
    }).toPass({ timeout: 20_000 });
    await expect(page.locator(".bus-marker-root.bus-marker--idle")).toHaveCount(0);
  });

  test("manual highlights temporarily override favorites", async ({
    page,
  }) => {
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    await expect(host).toHaveAttribute("data-active-routes", /SIM8/);
    const panel = await openLayersPanel(page);
    await panel.getByRole("button", { name: "SIM8", exact: true }).click();
    await panel.getByRole("button", { name: "SIM3C", exact: true }).click();
    await panel.getByRole("button", { name: "Close layers" }).click();
    await showFavoritesOnly(page);

    await expect(page.locator(".bus-marker")).toHaveCount(2);
    await expect(page.locator(".bus-marker-root.bus-marker--idle")).toHaveCount(0);
    await expect.poll(async () => Object.entries(await lineColors(page))
      .filter(([, color]) => color !== IDLE_LINE).map(([route]) => route).sort())
      .toEqual(["SIM3C", "SIM8"]);
    await expect(page.getByTestId("favorites-strip")).toHaveCount(0);
    const reopened = await openLayersPanel(page);
    await reopened.getByRole("button", { name: "Clear selection" }).click();
    await expect.poll(async () => (await lineColors(page)).SIM3C).toBe(IDLE_LINE);
    await expect(page.getByTestId("favorites-strip")).toBeVisible();
  });

  test("with no favorites saved there is no button, unless the mode was left on", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("st.favoriteRoutes", "[]");
    });
    await page.goto("/");
    const button = page.getByRole("button", { name: "Show only my favorite lines", exact: true });
    await expect(page.locator(".bus-marker")).toHaveCount(4, { timeout: 20_000 });
    await expect(button).toHaveCount(0);

    // Un-saving the last favorite while the mode is on must leave a way to turn it off.
    await openInApp(page, "/route/SIM8");
    const save = page.locator(".route-view .detail-header").getByRole("button");
    await save.click();
    await showFavoritesOnly(page);
    await save.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await openInApp(page, "/");
    await expect(page.locator(".favorites-strip--empty")).toContainText(
      FAVORITES_MODE_EMPTY_LINES,
    );
    await expect(page.locator(".bus-marker")).toHaveCount(4);
    await expect(page.locator(".bus-marker-root.bus-marker--idle")).toHaveCount(0);
  });
});
