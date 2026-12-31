import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";


test("locate menu and custom location indicator", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);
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
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 20_000,
  });

  await page.getByRole("button", { name: "Location options" }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Use my location" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Pick another spot" })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("locate-menu.png"),
    fullPage: false,
  });

  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6149,
        lon: -74.1345,
        at: new Date().toISOString(),
        source: "custom",
        label: "Test pin",
      }),
    );
  });
  await page.reload();
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 20_000,
  });
  const label = page.getByTestId("nearby-stops-location");
  await expect(label).toBeVisible();
  await expect(label).toContainText(/^Near /);
  await expect(page.locator(".where-to-location-mode")).toHaveCount(0);
  await expect(page.locator(".network-map-host .network-custom-location")).toBeVisible();
  const marker = page.locator(".network-map-host .network-user-location");
  await expect(marker).toHaveCount(1);
  await expect(marker.locator(".network-user-location__dot")).toBeVisible();
  // On home the pulse is the wave that reaches the nearby distance, not the dot's small halo.
  const crest = page.locator(".network-map-host .nearby-wave__crest").first();
  await expect(crest).toHaveCSS("animation-name", "nearby-wave");
  await expect(marker.locator(".network-user-location__halo")).toBeHidden();
  await expect(marker.locator(".network-user-location__cone")).toBeHidden();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(crest).toHaveCSS("animation-name", "none");
});