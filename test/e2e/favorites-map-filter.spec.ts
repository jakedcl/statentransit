import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const IDLE_LINE = "#b4bac4";

function busAt(id: string, route: string) {
  return { id, route, lat: 40.75, lon: -74.0, directionId: 0, bearing: 90 };
}

test.describe("favorites map filter", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "st.favoriteRoutes",
        JSON.stringify(["SIM1", "SIM8", "SIM22"]),
      );
      localStorage.setItem("statentransit.showFavoritesOnly", "false");
      localStorage.setItem("statentransit.showInactiveLines", "false");
    });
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
            busAt("b1", "SIM1"),
            busAt("b3c", "SIM3C"),
            busAt("b4c", "SIM4C"),
          ],
        },
      }),
    );
    await page.route("**/api/routes/active*", (r) =>
      r.fulfill({
        json: { asOf: new Date().toISOString(), windowMinutes: 30, routes: [] },
      }),
    );
  });

  test("Favorites pill greys non-favorite lines and hides their buses", async ({
    page,
  }) => {
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });

    await expect(host).not.toHaveAttribute("data-favorites-filter", /SIM/);
    await expect(page.locator(".bus-marker")).toHaveCount(5);

    await page.getByRole("button", { name: "Map layers" }).click();
    const favorites = page.getByRole("button", { name: "Favorites", exact: true });
    await expect(favorites).toHaveAttribute("aria-pressed", "false");
    await favorites.click();
    await expect(favorites).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".bus-marker")).toHaveCount(3);

    const lineColors = await page.evaluate((idle) => {
      const map = (
        document.querySelector(".network-map-host") as HTMLElement & {
          __maplibreMap?: import("maplibre-gl").Map;
        }
      ).__maplibreMap!;
      const src = map.getSource("network-lines") as { serialize: () => { data: { features: { properties?: { route?: string; lc?: string } }[] } } };
      const features = src.serialize().data.features;
      const favorites = new Set(["SIM1", "SIM8", "SIM22"]);
      const nonFav = features.filter(
        (f) => f.properties?.route && !favorites.has(String(f.properties.route)),
      );
      return {
        nonFavCount: nonFav.length,
        allGrey: nonFav.every((f) => f.properties?.lc === idle),
        sample: nonFav.slice(0, 3).map((f) => ({
          route: f.properties?.route,
          lc: f.properties?.lc,
        })),
      };
    }, IDLE_LINE);

    expect(lineColors.nonFavCount).toBeGreaterThan(0);
    expect(lineColors.allGrey).toBe(true);

    await expect(page.locator('.bus-marker-disc[title="SIM3C"]')).toHaveCount(0);
    await expect(page.locator('.bus-marker-disc[title="SIM4C"]')).toHaveCount(0);
  });
});