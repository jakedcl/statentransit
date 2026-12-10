import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SAMPLE_FAVORITES = ["SIM1", "SIM3C", "SIM23", "SIM33C"];

async function openLayers(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Map layers" }).click();
  const panel = page.locator("#layers-panel");
  await expect(panel).toBeVisible();
  return panel;
}

for (const { width, height, label } of [
  { width: 375, height: 812, label: "375x812" },
  { width: 375, height: 667, label: "375x667" },
  { width: 375, height: 567, label: "375x567-short-viewport" },
] as const) {
  test.describe(`compact layers panel (${label})`, () => {
    test.use({
      viewport: { width, height },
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

    test("fits without inner scroll and shows every SIM pill", async ({ page }) => {
      const panel = await openLayers(page);
      const metrics = await panel.evaluate((el) => {
        const routes = el.querySelectorAll(".layers-panel__routes .layers-line");
        return {
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          overflowY: getComputedStyle(el).overflowY,
          routeCount: routes.length,
          lastBottom: routes.length
            ? routes[routes.length - 1].getBoundingClientRect().bottom
            : 0,
          panelBottom: el.getBoundingClientRect().bottom,
        };
      });
      expect(metrics.routeCount).toBeGreaterThanOrEqual(10);
      expect(["hidden", "clip", "visible"]).toContain(metrics.overflowY);
      const slack = label === "375x567-short-viewport" ? 22 : 4;
      expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight + slack);
      expect(metrics.lastBottom).toBeLessThanOrEqual(metrics.panelBottom + 1);
    });

    test("fits with favorites filter chip row", async ({ page }) => {
      await page.evaluate((routes) => {
        localStorage.setItem("st.favoriteRoutes", JSON.stringify(routes));
      }, SAMPLE_FAVORITES);
      await page.reload();
      await expect(page.locator(".maplibregl-canvas").first()).toBeAttached({
        timeout: 20_000,
      });
      const panel = await openLayers(page);
      await expect(
        panel.getByRole("button", { name: "Favorites", exact: true }),
      ).toBeVisible();
      const metrics = await panel.evaluate((el) => {
        const routes = el.querySelectorAll(".layers-panel__routes .layers-line");
        return {
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          overflowY: getComputedStyle(el).overflowY,
          routeCount: routes.length,
          lastBottom: routes.length
            ? routes[routes.length - 1].getBoundingClientRect().bottom
            : 0,
          panelBottom: el.getBoundingClientRect().bottom,
        };
      });
      expect(metrics.routeCount).toBeGreaterThanOrEqual(10);
      const slack = label === "375x567-short-viewport" ? 22 : 4;
      expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight + slack);
      expect(metrics.lastBottom).toBeLessThanOrEqual(metrics.panelBottom + 1);
    });

    test("backdrop closes panel; sheet snap unchanged while open", async ({ page }) => {
      const sheet = page.locator(".sheet");
      await expect(sheet).toBeVisible();
      const snapBefore = await sheet.getAttribute("data-snap");
      await openLayers(page);
      await expect(sheet).toHaveAttribute("data-snap", snapBefore!);
      const backdrop = page.locator(".layers-panel-backdrop");
      const bb = (await backdrop.boundingBox())!;
      await backdrop.click({
        position: { x: 24, y: Math.max(24, bb.height * 0.12) },
      });
      await expect(page.locator("#layers-panel")).toHaveCount(0);
      await expect(sheet).toHaveAttribute("data-snap", snapBefore);
    });
  });
}