import { expect, test } from "@playwright/test";
import { homeLocationButton } from "./helpers/home-location";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.describe("mobile custom pick screenshots", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("map stays clean while searching and after pick", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: 40.6149,
          lon: -74.1345,
          at: new Date().toISOString(),
          source: "gps",
        }),
      );
    });
    await mockNetworkMapApi(page);
    await page.route("**/api/geocode/stops?*", (route) =>
      route.fulfill({
        json: {
          results: [
            {
              stopId: "501234",
              name: "Bay St / Borough Hall",
              lat: 40.642,
              lon: -74.077,
            },
          ],
        },
      }),
    );
    await page.route("**/api/geocode?*", (route) =>
      route.fulfill({ json: { results: [] } }),
    );
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });

    await homeLocationButton(page).click();
    await page.getByRole("menuitem", { name: "Set custom location" }).click();
    await expect(page.getByRole("dialog", { name: "Set custom location" })).toBeVisible();
    await page.screenshot({
      path: "/opt/cursor/artifacts/mobile-custom-open.png",
      fullPage: true,
    });

    await page.getByRole("combobox").fill("bay");
    await page.waitForTimeout(600);
    await expect(page.locator("#map-filter-bar")).toBeHidden();
    await page.screenshot({
      path: "/opt/cursor/artifacts/mobile-custom-search.png",
      fullPage: true,
    });

    await page.getByRole("option", { name: /Bay St/ }).click();
    await page.waitForTimeout(400);
    await expect(page.locator("#map-filter-bar")).toBeHidden();
    await page.screenshot({
      path: "/opt/cursor/artifacts/mobile-custom-picked.png",
      fullPage: true,
    });
  });
});