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

async function captureCorridor(
  page: import("@playwright/test").Page,
  viewport: { tag: string; width: number; height: number },
  pillOn: boolean,
) {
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
  const routeColorsPill = page
    .getByRole("group", { name: "Map layers" })
    .getByRole("button", { name: "Route colors", exact: true });
  await page.getByRole("button", { name: "Map layers" }).click();
  if (pillOn) {
    await routeColorsPill.click();
    await expect(routeColorsPill).toHaveAttribute("aria-pressed", "true");
  } else {
    await expect(routeColorsPill).toHaveAttribute("aria-pressed", "false");
  }

  await page.waitForFunction(
    () => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      };
      return Boolean(host?.__maplibreMap?.loaded());
    },
    { timeout: 20_000 },
  );

  const suffix = pillOn ? "route-colors-on" : "grey-default";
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
      path: `${ARTIFACT_DIR}/overlap-hylan-${viewport.tag}-${suffix}-z${label}.png`,
      fullPage: false,
    });
  }
}

test.describe("overlap corridor screenshots", () => {
  for (const viewport of [
    { tag: "mobile", width: 390, height: 844 },
    { tag: "desktop", width: 1280, height: 800 },
  ] as const) {
    test(`${viewport.tag} grey default (pill off)`, async ({ page }) => {
      await captureCorridor(page, viewport, false);
    });
    test(`${viewport.tag} route colors (pill on)`, async ({ page }) => {
      await captureCorridor(page, viewport, true);
    });
  }
});