import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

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

  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.getByRole("button", { name: "Location options" }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Reset to my location" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Set custom location" })).toBeVisible();
  await page.screenshot({
    path: `${ARTIFACT_DIR}/locate-menu.png`,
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
  const note = page.getByTestId("hub-note");
  await expect(note).toBeVisible();
  await expect(note).toContainText("Test pin");
  await expect(note.getByRole("button", { name: "Use my location" })).toBeVisible();
  await expect(page.locator(".where-to-location-mode")).toHaveCount(0);
  await expect(page.locator(".network-map-host .network-custom-location")).toBeVisible();
  await expect(page.locator(".network-map-host .network-user-location")).toHaveCount(0);
});