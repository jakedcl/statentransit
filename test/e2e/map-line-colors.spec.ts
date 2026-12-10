import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi, routeDirectionShape } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

type Host = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

const IDLE_CHIP_BG = "rgb(180, 186, 196)";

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
  await page.getByRole("button", { name: "Map layers" }).click();
  return { host, panel: page.getByRole("group", { name: "Map layers" }) };
}

test.describe("line colors by service", () => {
  test("lines with no live bus and no service are grey in the legend; running ones keep their color", async ({
    page,
  }) => {
    await mockFeeds(page, {
      vehicles: [busAt("b22", "SIM22"), busAt("b8", "SIM8")],
      status: "none-running",
    });
    const { host, panel } = await openLayers(page);
    await expect(host).toHaveAttribute("data-active-routes", "SIM22,SIM8");
    const idle = panel.getByRole("button", { name: "Highlight SIM1 on the map" });
    const live = panel.getByRole("button", { name: "Highlight SIM22 on the map" });
    await expect(idle).toHaveClass(/layers-line--idle/);
    await expect(idle).toHaveCSS("background-color", IDLE_CHIP_BG);
    await expect(live).not.toHaveClass(/layers-line--idle/);
    await expect(live).not.toHaveCSS("background-color", IDLE_CHIP_BG);
    // Grey chips stay tappable.
    await idle.click();
    await expect(page).toHaveURL(/\/route\/SIM1$/);
  });

  test("with both feeds unknown, nothing is grey", async ({ page }) => {
    await mockFeeds(page, { vehicles: "fail", status: "fail" });
    const { panel } = await openLayers(page);
    await expect(panel.getByRole("button", { name: "Highlight SIM1 on the map" })).toBeVisible();
    await expect(panel.locator(".layers-line--idle")).toHaveCount(0);
  });

  test("the Which line? chooser greys lines that are not running", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("statentransit.showInactiveLines", "true");
    });
    await mockFeeds(page, {
      vehicles: [busAt("b22", "SIM22"), busAt("b8", "SIM8")],
      status: "none-running",
    });
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-active-routes", "SIM22,SIM8", { timeout: 20_000 });
    // W 42nd St near Broadway: SIM8, SIM22, SIM25, SIM26 and SIM30 share the street.
    const pos = await page.evaluate(() => {
      const map = (document.querySelector(".network-map-host") as Host).__maplibreMap!;
      map.jumpTo({
        center: [-73.99085, 40.75766],
        zoom: 16,
        padding: { top: 0, left: 0, right: 0, bottom: 430 },
      });
      return new Promise<{ x: number; y: number }>((resolve) =>
        map.once("idle", () => {
          const p = map.project([-73.99085, 40.75766]);
          resolve({ x: p.x, y: p.y });
        }),
      );
    });
    const box = (await host.boundingBox())!;
    await page.mouse.click(box.x + pos.x, box.y + pos.y);
    const chooser = page.getByRole("group", { name: "Lines on this street" });
    await expect(chooser).toBeVisible();
    const running = chooser.getByRole("button", { name: "Highlight SIM22 on the map" });
    const idle = chooser.locator(".layers-line--faded").first();
    await expect(running).not.toHaveCSS("background-color", IDLE_CHIP_BG);
    await expect(idle).not.toHaveCSS("background-color", IDLE_CHIP_BG);
    await expect(idle).not.toHaveClass(/layers-line--idle/);
    const idleRoute = await idle.getAttribute("aria-label");
    await idle.click();
    await expect(page).toHaveURL(/\/route\/\w+$/);
    expect(idleRoute).toMatch(/Highlight SIM/);
  });

  test("mobile Which line? picker docks above the sheet with every chip visible", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockFeeds(page, {
      vehicles: [busAt("b22", "SIM22"), busAt("b8", "SIM8")],
      status: "none-running",
    });
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    const pos = await page.evaluate(() => {
      const map = (document.querySelector(".network-map-host") as Host).__maplibreMap!;
      map.jumpTo({
        center: [-73.99085, 40.75766],
        zoom: 16,
        padding: { top: 0, left: 0, right: 0, bottom: 430 },
      });
      return new Promise<{ x: number; y: number }>((resolve) =>
        map.once("idle", () => {
          const p = map.project([-73.99085, 40.75766]);
          resolve({ x: p.x, y: p.y });
        }),
      );
    });
    const box = (await host.boundingBox())!;
    await page.mouse.click(box.x + pos.x, box.y + pos.y);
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
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/which-line-picker-mobile-390.png`,
      fullPage: false,
    });
  });

  test("the Which line? chooser closes on outside taps and user map gestures", async ({ page }) => {
    await mockFeeds(page, {
      vehicles: [busAt("b22", "SIM22"), busAt("b8", "SIM8")],
      status: "none-running",
    });
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    const pos = await page.evaluate(() => {
      const map = (document.querySelector(".network-map-host") as Host).__maplibreMap!;
      map.jumpTo({
        center: [-73.99085, 40.75766],
        zoom: 16,
        padding: { top: 0, left: 0, right: 0, bottom: 430 },
      });
      return new Promise<{ x: number; y: number }>((resolve) =>
        map.once("idle", () => {
          const p = map.project([-73.99085, 40.75766]);
          resolve({ x: p.x, y: p.y });
        }),
      );
    });
    const box = (await host.boundingBox())!;
    await page.mouse.click(box.x + pos.x, box.y + pos.y);
    const chooser = page.getByRole("group", { name: "Lines on this street" });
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

    await page.mouse.click(box.x + pos.x, box.y + pos.y);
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
