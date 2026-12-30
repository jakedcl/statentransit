import { expect, test, type Locator } from "@playwright/test";
import {
  mockGtfsGeoNearbyStops,
  mockNetworkMapApi,
  routeArrivalsPollBatchStatic,
} from "./helpers/mock-network-map-api";
import { directionButton, openInApp, pickDirection, showFavoritesOnly } from "./helpers/filters";
import { openLayersPanel } from "./helpers/layers-panel";

test.describe("travel direction filter (mobile)", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("filters last while you move around the app, and a new visit starts clean", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
      );
      // Left behind by versions that saved these.
      localStorage.setItem("statentransit.travelDirectionFilter", "to_staten_island");
      localStorage.setItem("statentransit.lineFilter", JSON.stringify(["SIM33"]));
      localStorage.setItem("statentransit.showInactiveLines", "true");
      localStorage.setItem("statentransit.showFavoritesOnly", "true");
      localStorage.setItem("st.favoriteRoutes", JSON.stringify(["SIM8"]));
    });
    await mockGtfsGeoNearbyStops(
      page,
      [{ stopId: "200535", name: "Victory Blvd / Mountainview Av", lat: 40.615, lon: -74.135 }],
      "to_city",
      { "200535": ["SIM3C"] },
    );
    await routeArrivalsPollBatchStatic(page, {
      "200535": {
        stopCode: "200535",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        arrivals: [],
        alerts: [],
      },
    });

    const favorites = page.getByRole("button", {
      name: "Show only my favorite lines",
      exact: true,
    });
    const badge = page.getByTestId("line-filter-badge");
    const idleSwitch = (panel: Locator) =>
      panel.getByRole("switch", { name: "Show lines not running now" });
    // On Staten Island, so it starts to Manhattan.
    const expectClean = async () => {
      await expect(directionButton(page)).toHaveAccessibleName("Travel direction: To Manhattan", {
        timeout: 20_000,
      });
      await expect(favorites).toHaveAttribute("aria-pressed", "false");
      await expect(badge).toHaveCount(0);
      const panel = await openLayersPanel(page);
      await expect(idleSwitch(panel)).toHaveAttribute("aria-checked", "false");
      return panel;
    };

    await page.goto("/");
    const panel = await expectClean();
    await idleSwitch(panel).click();
    await panel.getByRole("button", { name: "SIM3C", exact: true }).click();
    await panel.getByRole("button", { name: "Close layers" }).click();
    await showFavoritesOnly(page);
    await pickDirection(page, "To Staten Island");

    await openInApp(page, "/route/SIM8");
    await expect(page.locator(".route-view")).toBeVisible();
    await openInApp(page, "/");
    await expect(directionButton(page)).toHaveAccessibleName("Travel direction: To Staten Island");
    await expect(badge).toHaveText("1");
    await expect(favorites).toHaveAttribute("aria-pressed", "true");

    await page.reload();
    await expectClean();
  });
});
