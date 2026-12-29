import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const CHICAGO = { latitude: 41.8781, longitude: -87.6298 };

test.describe("mobile custom pick screenshots", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("Chicago hub flow: map stays clean while searching and after pick", async ({
    page,
    context,
  }) => {
    await context.setGeolocation({ ...CHICAGO, accuracy: 40 });
    await context.grantPermissions(["geolocation"]);
    await page.addInitScript(() => localStorage.removeItem("statentransit.userLocation"));
    await mockNetworkMapApi(page);
    await page.route("**/api/geocode/stops?*", (route) =>
      route.fulfill({
        json: {
          results: [
            {
              stopId: "200123",
              name: "St George Ferry Terminal, Staten Island",
              lat: 40.643,
              lon: -74.074,
            },
          ],
        },
      }),
    );
    await page.route("**/api/geocode?*", (route) =>
      route.fulfill({ json: { results: [] } }),
    );
    await page.goto("/");
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId("hub-note")).toContainText("outside the area these buses serve");

    await page.getByRole("button", { name: "Pick another spot" }).click();
    await expect(page.getByRole("dialog", { name: "Pick another spot" })).toBeVisible();
    await page.screenshot({
      path: "/opt/cursor/artifacts/mobile-custom-open.png",
      fullPage: true,
    });

    await page.getByRole("combobox").fill("St George Ferry Terminal");
    await page.waitForTimeout(800);
    await expect(page.locator("#map-filter-bar")).toBeHidden();
    const padding = await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
        __readMapPadding?: () => { bottom: number };
      };
      const read = host.__readMapPadding?.();
      const onMap = host.__maplibreMap?.getPadding();
      return { readBottom: read?.bottom, mapBottom: onMap?.bottom };
    });
    expect(padding.mapBottom).toBe(padding.readBottom);

    await page.screenshot({
      path: "/opt/cursor/artifacts/mobile-custom-search.png",
      fullPage: true,
    });

    await page.getByRole("option", { name: /St George Ferry Terminal/ }).click();
    await page.waitForTimeout(400);
    await page.screenshot({
      path: "/opt/cursor/artifacts/mobile-custom-picked.png",
      fullPage: true,
    });
  });
});