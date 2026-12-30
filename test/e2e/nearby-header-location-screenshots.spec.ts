import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";
/** Downtown-ish custom pin so Nearby loads SIM stops in fixture mode. */
const CUSTOM_DOWNTOWN = { lat: 40.7132, lon: -74.0089 };
const SI_GPS = { lat: 40.6149, lon: -74.1345 };

test.describe("Nearby header location screenshots", () => {
  test.use({ isMobile: true, hasTouch: true });

  for (const [width, height, tag] of [
    [375, 812, "375x812"],
    [390, 844, "390x844"],
  ] as const) {
    test(`picked spot full viewport (${tag})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript((point) => {
        localStorage.setItem(
          "statentransit.userLocation",
          JSON.stringify({
            lat: point.lat,
            lon: point.lon,
            at: new Date().toISOString(),
            source: "custom",
          }),
        );
      }, CUSTOM_DOWNTOWN);
      await mockNetworkMapApi(page);
      await page.goto("/");
      await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({ timeout: 25_000 });
      const label = page.getByTestId("nearby-stops-location");
      await expect(label).toBeVisible();
      await expect(page.getByRole("button", { name: "Refresh arrivals" })).toBeVisible();
      mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: `${ARTIFACT_DIR}/nearby-header-picked-spot-${tag}.png`,
        fullPage: false,
      });
    });

    test(`GPS full viewport (${tag})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript((point) => {
        localStorage.setItem(
          "statentransit.userLocation",
          JSON.stringify({
            lat: point.lat,
            lon: point.lon,
            at: new Date().toISOString(),
            source: "gps",
          }),
        );
      }, SI_GPS);
      await mockNetworkMapApi(page);
      await page.goto("/");
      await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({ timeout: 25_000 });
      await expect(page.getByTestId("nearby-stops-location")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Refresh arrivals" })).toBeVisible();
      await page.screenshot({
        path: `${ARTIFACT_DIR}/nearby-header-gps-${tag}.png`,
        fullPage: false,
      });
    });

    test(`location menu after label tap (${tag})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript((point) => {
        localStorage.setItem(
          "statentransit.userLocation",
          JSON.stringify({
            lat: point.lat,
            lon: point.lon,
            at: new Date().toISOString(),
            source: "custom",
          }),
        );
      }, CUSTOM_DOWNTOWN);
      await mockNetworkMapApi(page);
      await page.goto("/");
      await expect(page.getByTestId("nearby-stops-location")).toBeVisible({ timeout: 25_000 });
      await page.getByTestId("nearby-stops-location").click();
      await expect(page.locator("#location-menu")).toBeVisible();
      await page.screenshot({
        path: `${ARTIFACT_DIR}/nearby-header-location-menu-${tag}.png`,
        fullPage: false,
      });
    });
  }
});