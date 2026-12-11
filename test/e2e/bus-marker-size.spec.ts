import { expect, test } from "@playwright/test";
import { mockNetworkMapApi, routeDirectionShape } from "./helpers/mock-network-map-api";

function shapeMid(route: string): { lat: number; lon: number } {
  const poly = routeDirectionShape(route, 0);
  const [lat, lon] = poly[Math.floor(poly.length / 2)];
  return { lat, lon };
}

test.describe("live bus markers are readable on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  for (const zoom of [12, 15]) {
    test(`route labels are big enough to read at zoom ${zoom}`, async ({ page }) => {
      await mockNetworkMapApi(page);
      const sim8 = shapeMid("SIM8");
      const sim3c = shapeMid("SIM3C");
      await page.route("**/api/vehicles", (route) =>
        route.fulfill({
          json: {
            asOf: new Date().toISOString(),
            fetchedAt: new Date().toISOString(),
            source: "fixture",
            routes: ["SIM8", "SIM3C"],
            vehicles: [
              { id: "b1", route: "SIM8", lineRef: "MTA NYCT_SIM8", directionId: 0, direction: "Midtown", ...sim8, bearing: 90, occupancy: null },
              { id: "b2", route: "SIM3C", lineRef: "MTA NYCT_SIM3C", directionId: 0, direction: "Midtown", ...sim3c, bearing: 90, occupancy: null },
            ],
          },
        }),
      );
      await page.goto("/map");
      await page.waitForFunction(
        () =>
          document.querySelector(".network-map-host")?.getAttribute("data-map-lines") ===
          "maplibre",
        undefined,
        { timeout: 45_000 },
      );
      await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
        timeout: 20_000,
      });
      await page.waitForTimeout(1500); // let the initial framing settle before we move the camera
      await page.evaluate(
        ({ lat, lon, z }) => {
          const host = document.querySelector(".network-map-host") as HTMLElement & {
            __maplibreMap?: import("maplibre-gl").Map;
          };
          host.__maplibreMap?.jumpTo({ center: [lon, lat], zoom: z });
        },
        { ...sim8, z: zoom },
      );
      await page.waitForTimeout(800);
      await expect(page.locator(".bus-marker-disc").first()).toBeVisible({ timeout: 15_000 });

      const sizes = await page.evaluate(() =>
        [...document.querySelectorAll(".bus-marker-disc")].map((disc) => {
          const code = disc.querySelector(".bus-marker-code") as HTMLElement;
          return {
            label: code.textContent,
            disc: disc.getBoundingClientRect().width,
            font: parseFloat(getComputedStyle(code).fontSize),
          };
        }),
      );
      expect(sizes.length).toBeGreaterThanOrEqual(2);
      for (const s of sizes) {
        expect(s.disc, `${s.label} disc`).toBeGreaterThanOrEqual(zoom >= 15 ? 34 : 26);
        expect(s.font, `${s.label} label`).toBeGreaterThanOrEqual(12);
      }
    });
  }
});
