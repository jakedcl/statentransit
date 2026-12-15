import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

test("home location chrome screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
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
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 20_000,
  });

  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/home-location-half-sheet.png`,
    fullPage: false,
  });

  await page.getByRole("button", { name: /Resize panel/ }).click();
  await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");
  await page.screenshot({
    path: `${ARTIFACT_DIR}/home-location-full-sheet.png`,
    fullPage: false,
  });
});