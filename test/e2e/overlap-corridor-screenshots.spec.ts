import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

/** Hylan Blvd / Richmond Ave — busy SIM overlap corridor. */
const CORRIDOR = { lat: 40.612, lon: -74.074 };
const ZOOMS = [
  { label: "normal", zoom: 13 },
  { label: "max", zoom: 19 },
] as const;

test.describe("overlap corridor screenshots (inactive pill on)", () => {
  for (const viewport of [
    { tag: "mobile", width: 390, height: 844 },
    { tag: "desktop", width: 1280, height: 800 },
  ] as const) {
    test(`${viewport.tag} at normal and max zoom`, async ({ page }) => {
      mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await mockNetworkMapApi(page);
      await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
      await page.route("**/api/vehicles", (r) =>
        r.fulfill({
          json: {
            asOf: new Date().toISOString(),
            fetchedAt: new Date().toISOString(),
            source: "fixture",
            routes: [],
            vehicles: [],
          },
        }),
      );
      await page.route("**/api/routes/active*", (r) =>
        r.fulfill({ json: { asOf: new Date().toISOString(), windowMinutes: 60, routes: [] } }),
      );

      await page.goto("/");
      await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
        timeout: 25_000,
      });
      await page.getByRole("button", { name: "Map layers" }).click();
      const panel = page.getByRole("group", { name: "Map layers" });
      const inactivePill = panel.getByRole("button", { name: "Inactive lines", exact: true });
      await inactivePill.click();
      await expect(inactivePill).toHaveAttribute("aria-pressed", "true");

      await page.waitForFunction(
        () => {
          const host = document.querySelector(".network-map-host") as HTMLElement & {
            __maplibreMap?: import("maplibre-gl").Map;
          };
          return Boolean(host?.__maplibreMap?.loaded());
        },
        { timeout: 20_000 },
      );

      for (const { label, zoom } of ZOOMS) {
        await page.evaluate(
          ({ lat, lon, zoom: z }) => {
            const host = document.querySelector(".network-map-host") as HTMLElement & {
              __maplibreMap?: import("maplibre-gl").Map;
            };
            host.__maplibreMap?.jumpTo({ center: [lon, lat], zoom: z, duration: 0 });
          },
          { ...CORRIDOR, zoom },
        );
        await page.waitForTimeout(600);
        await page.screenshot({
          path: `${ARTIFACT_DIR}/overlap-hylan-${viewport.tag}-z${label}.png`,
          fullPage: false,
        });
      }
    });
  }
});