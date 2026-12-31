import { expect, test, type Page } from "@playwright/test";
import { routeMapColor } from "../../config/route-palette";
import { INACTIVE_LINE_COLOR, inactiveRouteColor } from "../../client/lib/route-line-colors";
import { mockNetworkMapApi, routeDirectionShape } from "./helpers/mock-network-map-api";
import { fireMapClickAt } from "./helpers/map-click";
import { setShowIdleLines } from "./helpers/layers-panel";
import { waitForMapSettled } from "./helpers/network-map-ready";
import { jumpToWithMapPadding, waitE2eMapPaddingReady } from "./helpers/map-viewport-padding";


type Host = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

/** Every distinct color the map draws bus lines in, shared-street stripes included. */
async function mapLineColors(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const map = (document.querySelector(".network-map-host") as Host).__maplibreMap!;
    const colors = new Set<string>();
    for (const layer of ["network-line-base", "network-overlap-solid"]) {
      for (const { properties: p } of map.querySourceFeatures(map.getLayer(layer)!.source)) {
        if (p.lc) colors.add(p.lc);
        for (let k = 0; k < Number(p.n ?? 0); k++) colors.add(p[`c${k}`]);
      }
    }
    return [...colors];
  });
}

const IDLE_CHIP_BG = "rgb(146, 179, 211)";

async function jumpToLineTap(page: Page, lon: number, lat: number, zoom = 16) {
  await waitE2eMapPaddingReady(page);
  await jumpToWithMapPadding(page, { lat, lon }, zoom);
  await waitForMapSettled(page);
}

const W42ND_SHARED_ST = { lon: -73.99085, lat: 40.75766 };

async function openSharedStreetChooser(
  page: Page,
  at: { lon: number; lat: number } = W42ND_SHARED_ST,
) {
  const choice = page.getByRole("group", { name: "Lines on this street" });
  for (let attempt = 0; attempt < 4; attempt++) {
    await fireMapClickAt(page, at);
    try {
      await expect(choice).toBeVisible({ timeout: 4_000 });
      return choice;
    } catch (error) {
      if (attempt === 3) throw error;
      await waitForMapSettled(page);
    }
  }
  return choice;
}

function busAt(id: string, route: string) {
  const poly = routeDirectionShape(route, 0);
  const [lat, lon] = poly[Math.floor(poly.length / 2)];
  return { id, route, lat, lon, directionId: 0, bearing: 90 };
}

async function mockFeeds(
  page: Page,
  opts: { vehicles: ReturnType<typeof busAt>[] | "fail"; status: "none-running" | "fail" },
) {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/vehicles", (r) =>
    opts.vehicles === "fail"
      ? r.fulfill({ status: 500, body: "down" })
      : r.fulfill({
          json: {
            asOf: new Date().toISOString(),
            fetchedAt: new Date().toISOString(),
            source: "fixture",
            routes: [],
            vehicles: opts.vehicles,
          },
        }),
  );
  await page.route("**/api/routes/active*", (r) =>
    opts.status === "fail"
      ? r.fulfill({ status: 500, body: "down" })
      : r.fulfill({ json: { asOf: new Date().toISOString(), windowMinutes: 30, routes: [] } }),
  );
}

async function openLayers(page: Page) {
  await page.goto("/");
  const host = page.locator(".network-map-host");
  await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
  await page.getByRole("button", { name: "Highlight lines" }).click();
  return { host, panel: page.getByRole("group", { name: "Highlight lines" }) };
}

/** Layers panel with inline line chips (same color states as the old nested picker). */
async function openLineChipPanel(page: Page) {
  const { host, panel } = await openLayers(page);
  return { host, panel };
}

test.describe("line colors by service", () => {
  test.describe.configure({ retries: process.env.CI ? 2 : 0 });
  test("lines with no live bus and no service are grey in the legend; running ones keep their color", async ({
    page,
  }) => {
    await mockFeeds(page, {
      vehicles: [busAt("b22", "SIM22"), busAt("b8", "SIM8")],
      status: "none-running",
    });
    const { host, panel } = await openLineChipPanel(page);
    await expect(host).toHaveAttribute("data-active-routes", "SIM22,SIM8");
    const idle = panel.getByRole("button", { name: "SIM1", exact: true });
    const live = panel.getByRole("button", { name: "SIM22", exact: true });
    await expect(idle).toHaveClass(/layers-line--faded/);
    await expect(idle).toHaveCSS("background-color", IDLE_CHIP_BG);
    await expect(live).not.toHaveClass(/layers-line--faded/);
    await expect(live).not.toHaveCSS("background-color", IDLE_CHIP_BG);
    // Grey chips stay pickable.
    await idle.click();
    await expect(idle).toHaveAttribute("aria-pressed", "true");
    await expect(host).toHaveAttribute("data-line-filter", "SIM1");
    // Manual selection lifts idle routes to full color and keeps the network in grey.
    await expect.poll(async () => (await mapLineColors(page)).sort()).toEqual(
      [INACTIVE_LINE_COLOR, routeMapColor("SIM1")].sort(),
    );
    await expect(idle).toHaveCSS("background-color", "rgb(21, 117, 197)");
    // The list says so too, and only marks the idle lines once a running one is picked.
    const note = page.locator(".line-filter-note__routes");
    await expect(note).toHaveText("SIM1Not running");
    await live.click();
    await expect(note).toHaveText("SIM22Not runningSIM1");
    // With nothing picked, idle lines go back to grey.
    await panel.getByRole("button", { name: "Clear selection" }).click();
    await expect.poll(() => mapLineColors(page)).toContain(inactiveRouteColor(routeMapColor("SIM1")));
  });

  test("with both feeds unknown, nothing is grey", async ({ page }) => {
    await mockFeeds(page, { vehicles: "fail", status: "fail" });
    const { panel } = await openLineChipPanel(page);
    await expect(panel.getByRole("button", { name: "SIM1", exact: true })).toBeVisible();
    await expect(panel.locator(".layers-line--faded")).toHaveCount(0);
  });

  test("Show all route colors applies to the shared street chooser", async ({ page }) => {
    await mockFeeds(page, {
      vehicles: [busAt("b22", "SIM22"), busAt("b8", "SIM8")],
      status: "none-running",
    });
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    await expect(host).toHaveAttribute("data-active-routes", /SIM22/);
    await setShowIdleLines(page, true);
    // W 42nd St near Broadway: SIM8, SIM22, SIM25, SIM26 and SIM30 share the street.
    await jumpToLineTap(page, W42ND_SHARED_ST.lon, W42ND_SHARED_ST.lat);
    const chooser = await openSharedStreetChooser(page);
    await expect(chooser).toBeVisible({ timeout: 10_000 });
    const running = chooser.getByRole("button", { name: "Highlight SIM22 on the map" });
    const idle = chooser.getByRole("button", { name: "Highlight SIM25 on the map" });
    await expect(running).not.toHaveCSS("background-color", IDLE_CHIP_BG);
    await expect(idle).toHaveCSS("background-color", "rgb(249, 167, 13)");
    await expect(idle).not.toHaveCSS("background-color", IDLE_CHIP_BG);
    await expect(idle).not.toHaveClass(/layers-line--faded/);
    await idle.click();
    await expect(page).toHaveURL(/\/route\/SIM25$/);
  });

  test("mobile Which line? picker docks above the sheet with every chip visible", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockFeeds(page, {
      vehicles: [busAt("b22", "SIM22"), busAt("b8", "SIM8")],
      status: "none-running",
    });
    await page.goto("/?zoom=16");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    await jumpToLineTap(page, W42ND_SHARED_ST.lon, W42ND_SHARED_ST.lat);
    await openSharedStreetChooser(page);
    const chooser = page.locator(".line-choice--dock");
    await expect(chooser).toBeVisible();
    const sheet = page.locator(".sheet");
    const sheetTop = (await sheet.boundingBox())!.y;
    const chips = chooser.locator(".layers-line");
    const count = await chips.count();
    expect(count).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < count; i++) {
      const chip = (await chips.nth(i).boundingBox())!;
      expect(chip.y + chip.height).toBeLessThanOrEqual(sheetTop + 0.5);
      expect(chip.x).toBeGreaterThanOrEqual(0);
      expect(chip.x + chip.width).toBeLessThanOrEqual(390 + 0.5);
    }
    await page.screenshot({
      path: test.info().outputPath("which-line-picker-mobile-390.png"),
      fullPage: false,
    });
  });

  test("the Which line? chooser closes on outside taps and user map gestures", async ({ page }) => {
    await mockFeeds(page, {
      vehicles: [busAt("b22", "SIM22"), busAt("b8", "SIM8")],
      status: "none-running",
    });
    await page.goto("/?zoom=16");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    await expect(host).toHaveAttribute("data-map-lines", "maplibre", { timeout: 20_000 });
    await jumpToLineTap(page, W42ND_SHARED_ST.lon, W42ND_SHARED_ST.lat);
    const chooser = await openSharedStreetChooser(page);
    await expect(chooser).toBeVisible();

    await page.evaluate(() => {
      const map = (document.querySelector(".network-map-host") as Host).__maplibreMap!;
      map.panBy([80, 40], { animate: false });
    });
    await expect(chooser).toBeVisible();

    const canvas = page.locator(".maplibregl-canvas").first();
    const canvasBox = (await canvas.boundingBox())!;
    const startX = canvasBox.x + canvasBox.width * 0.25;
    const startY = canvasBox.y + canvasBox.height * 0.22;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 110, startY + 70, { steps: 12 });
    await page.mouse.up();
    await expect(chooser).toHaveCount(0);

    await openSharedStreetChooser(page);
    await expect(chooser).toBeVisible();

    await page.getByRole("link", { name: "Plan a trip, choose destination" }).click();
    await expect(chooser).toHaveCount(0);
    await expect(page).toHaveURL(/\/plan/);
  });

  test("a highlighted line shows only its own buses", async ({ page }) => {
    await mockFeeds(page, {
      vehicles: [busAt("b22", "SIM22"), busAt("b8", "SIM8"), busAt("b1", "SIM1")],
      status: "none-running",
    });
    await page.goto("/");
    const markers = page.locator(".bus-marker");
    await expect(markers).toHaveCount(3, { timeout: 20_000 });
    await page.evaluate(() =>
      (window as unknown as { __selectNetworkRoute: (r: string | null) => void }).__selectNetworkRoute(
        "SIM22",
      ),
    );
    await expect(markers).toHaveCount(1);
    await expect(markers.first().getByRole("img")).toHaveAccessibleName("22");
    await page.evaluate(() =>
      (window as unknown as { __selectNetworkRoute: (r: string | null) => void }).__selectNetworkRoute(
        null,
      ),
    );
    await expect(markers).toHaveCount(3);
  });
});
