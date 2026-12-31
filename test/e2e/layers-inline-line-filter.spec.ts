import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.describe("layers panel inline line filter", () => {
  test.use({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });

  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (route) =>
      route.fulfill({ json: { fixtureMode: false } }),
    );
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({ json: { vehicles: [], routes: [] } }),
    );
    await page.goto("/");
    await expect(page.locator(".maplibregl-canvas").first()).toBeAttached({
      timeout: 20_000,
    });
  });

  test("tapping a line chip filters without opening the line picker", async ({ page }) => {
    await page.locator("#layers-toggle").click();
    await expect(page.locator("#layers-panel")).toBeVisible();
    await expect(page.locator("#line-filter-picker")).toHaveCount(0);
    await expect(page.getByText("Tap to filter")).toHaveCount(0);

    await page.getByRole("button", { name: "SIM1", exact: true }).click();
    await expect(page.locator("#line-filter-picker")).toHaveCount(0);
    const panel = page.locator("#layers-panel");
    await expect(panel).toBeVisible();
    const clear = panel.getByRole("button", { name: "Clear selection" });
    await expect(clear).toBeVisible();

    await clear.click();
    await expect(clear).toHaveCount(0);
  });
});