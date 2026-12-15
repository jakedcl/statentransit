import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { homeLocationButton } from "./helpers/home-location";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

async function expectMenuAnchoredToButton(page: import("@playwright/test").Page) {
  const button = homeLocationButton(page);
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const btnBox = (await button.boundingBox())!;
  const menuBox = (await menu.boundingBox())!;
  const below = menuBox.y >= btnBox.y + btnBox.height - 4;
  const above = menuBox.y + menuBox.height <= btnBox.y + 4;
  expect(below || above).toBe(true);
  expect(Math.abs(menuBox.x + menuBox.width - (btnBox.x + btnBox.width))).toBeLessThan(48);
}

test.describe("location menu opens beside the home button", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("location off shows all three actions next to the button (mobile)", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.userLocation");
    });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });

    await homeLocationButton(page).click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: "Use my location" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /Downtown hub/ })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Set custom location" })).toBeVisible();
    await expectMenuAnchoredToButton(page);

    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-mobile-off.png`,
      fullPage: false,
    });

    await page.getByRole("button", { name: /Resize panel/ }).click();
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");
    await homeLocationButton(page).click();
    await expectMenuAnchoredToButton(page);
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-mobile-full.png`,
      fullPage: false,
    });
  });

  test("location off on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.userLocation");
    });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await homeLocationButton(page).click();
    await expectMenuAnchoredToButton(page);
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-desktop-off.png`,
      fullPage: false,
    });
  });

  test("stored location shows reset label and hub menu (desktop)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: 40.7128,
          lon: -74.006,
          at: new Date().toISOString(),
          source: "hub",
          label: "Downtown hub",
        }),
      );
    });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });

    await homeLocationButton(page).click();
    await expect(page.getByRole("menuitem", { name: "Reset to my location" })).toBeVisible();
    await expectMenuAnchoredToButton(page);

    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-desktop-hub.png`,
      fullPage: false,
    });
  });
});