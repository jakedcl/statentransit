import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * Phone-size screenshots of the faded network against a deployed preview (or any base
 * serving real data). Opt-in: set FADED_MAP_BASE, e.g.
 *   FADED_MAP_BASE=https://map-matched-corridors-statentransit.statentransit.workers.dev
 */
const ARTIFACT_DIR = process.env.FADED_MAP_ARTIFACTS ?? "/opt/cursor/artifacts";
const BASE = process.env.FADED_MAP_BASE;

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

async function jumpAndSettle(page: Page, lat: number, lon: number, zoom: number) {
  await page.evaluate(
    ({ lat, lon, zoom }) => {
      const host = document.querySelector(".network-map-host") as MapHost;
      host.__maplibreMap?.jumpTo({ center: [lon, lat], zoom });
    },
    { lat, lon, zoom },
  );
  await page.waitForTimeout(600);
  await page.waitForFunction(
    () => {
      const m = (document.querySelector(".network-map-host") as MapHost)?.__maplibreMap;
      return Boolean(m?.areTilesLoaded?.() && m.loaded());
    },
    undefined,
    { timeout: 20_000 },
  );
  await page.waitForTimeout(400);
}

async function selectRoute(page: Page, route: string | null) {
  await page.evaluate((r) => {
    (window as unknown as { __selectNetworkRoute?: (r: string | null) => void })
      .__selectNetworkRoute?.(r);
  }, route);
  await expect(page.locator(".network-map-host")).toHaveAttribute(
    "data-selected-route",
    route ?? "",
  );
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${ARTIFACT_DIR}/${name}.png`, fullPage: false });
}

test.describe("faded network screenshots", () => {
  test.skip(!BASE, "set FADED_MAP_BASE to a deployed preview");
  test.setTimeout(180_000);

  test("390x844 faded network, highlight, and street-level corridors", async ({ page }) => {
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/map`);
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-lines", "maplibre", { timeout: 60_000 });
    await expect(host).toHaveAttribute("data-basemap", "openfreemap", { timeout: 30_000 });

    await jumpAndSettle(page, 40.7105, -74.0085, 14);
    await shot(page, "faded-lower-manhattan-z14");

    await jumpAndSettle(page, 40.7565, -73.9905, 14);
    await shot(page, "faded-midtown-42nd-z14");

    await page.locator(".ui-sheet__toggle").click();
    await page.getByRole("button", { name: "Highlight SIM8 on the map" }).click();
    await expect(host).toHaveAttribute("data-selected-route", "SIM8");
    await page.locator(".ui-sheet__toggle").click();
    await jumpAndSettle(page, 40.7565, -73.9905, 14);
    await shot(page, "highlight-sim8-midtown-z14");

    await selectRoute(page, "SIM4C");
    await jumpAndSettle(page, 40.7122, -74.0072, 16.5);
    await shot(page, "city-hall-park-sim4c-z16_5");

    await selectRoute(page, "SIM8");
    await jumpAndSettle(page, 40.7585, -73.9935, 16.5);
    await shot(page, "9th-ave-42nd-sim8-z16_5");

    await selectRoute(page, null);
    await jumpAndSettle(page, 40.7122, -74.0072, 16.5);
    await shot(page, "city-hall-park-faded-z16_5");
    await jumpAndSettle(page, 40.7585, -73.9935, 16.5);
    await shot(page, "9th-ave-42nd-faded-z16_5");

    await jumpAndSettle(page, 40.71125, -74.00675, 19);
    await shot(page, "city-hall-z19-crisp");
  });
});
