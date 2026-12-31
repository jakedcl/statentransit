import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const NYC_FIX = { latitude: 40.6149, longitude: -74.1345, accuracy: 35 };

test("shows the live GPS dot on load when geolocation is granted", async ({
  page,
  context,
}) => {
  await context.setGeolocation(NYC_FIX);
  await context.grantPermissions(["geolocation"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
  });
  await mockNetworkMapApi(page);
  await page.goto("/map");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 25_000,
  });
  const dot = page.locator(".network-map-host .network-user-location");
  await expect(dot).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".network-map-host .network-custom-location")).toHaveCount(0);

  await page.locator(".network-map-host").screenshot({
    path: test.info().outputPath("user-location-dot.png"),
  });
});