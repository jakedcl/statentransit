import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

const limits = (page: Page) =>
  page.evaluate(() => {
    const map = (document.querySelector(".network-map-host") as MapHost).__maplibreMap!;
    return map.getMaxBounds()?.toArray().flat() ?? null;
  });

test("the map keeps its pan limits on a route and after going home", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString(), source: "gps" }),
    );
  });
  await mockNetworkMapApi(page);
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 20_000,
  });
  const home = await limits(page);
  expect(home).not.toBeNull();

  await page.evaluate(() => history.pushState(null, "", "/route/SIM4C"));
  await expect(page.getByRole("button", { name: "Go home" })).toBeVisible();
  // Let the route fit finish; it lifts the limits while it moves.
  await page.waitForTimeout(1500);
  expect(await limits(page)).not.toBeNull();

  await page.getByRole("button", { name: "Go home" }).tap();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => limits(page)).toEqual(home);
});
