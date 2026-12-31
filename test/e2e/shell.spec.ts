import { expect, test } from "@playwright/test";
import { DESKTOP_SIDEBAR_MAP_LEFT_PAD_PX } from "../../client/lib/map-viewport";
import { snapHeights } from "../../client/shell/BottomSheet";
import { homeLocationButton } from "./helpers/home-location";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.describe("map-first shell", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));
    await page.route("**/api/network/vehicles", (route) =>
      route.fulfill({
        json: {
          asOf: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          source: "fixture",
          routes: [],
          vehicles: [],
        },
      }),
    );
  });

  test("one map behind a half-height sheet, no top nav", async ({ page }) => {
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host.locator(".maplibregl-canvas")).toBeAttached({ timeout: 20_000 });
    await expect(host).toHaveAttribute("data-map-init", /.+/);

    const sheet = page.locator(".sheet");
    await expect(sheet).toHaveAttribute("data-snap", "half");
    const box = await sheet.boundingBox();
    expect(Math.round(box!.height)).toBe(snapHeights(844).half);

    await expect(page.locator("nav a[href='/plan']")).toHaveCount(0);
    await expect(page.locator(".nav-pill")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "SimBus home" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Highlight lines" })).toBeVisible();
    await expect(
      page.locator(".where-to-row__tools").getByRole("button", {
        name: "Location options",
      }),
    ).toBeVisible();
    await expect(page.locator(".maplibregl-canvas")).toHaveCount(1);
  });

  test("the handle button cycles snaps and sets --sheet-h", async ({ page }) => {
    await page.goto("/");
    const sheet = page.locator(".sheet");
    const handle = page.locator(".sheet__handle");
    const sheetH = () =>
      page.locator(".shell").evaluate((el) => el.style.getPropertyValue("--sheet-h"));

    await expect(sheet).toHaveAttribute("data-snap", "half");
    expect(await sheetH()).toBe(`${snapHeights(844).half}px`);
    await handle.click();
    await expect(sheet).toHaveAttribute("data-snap", "full");
    await handle.click();
    await expect(sheet).toHaveAttribute("data-snap", "peek");
    await expect.poll(async () => Math.round((await sheet.boundingBox())!.height)).toBe(120);
    expect(await sheetH()).toBe("120px");
    await handle.focus();
    await page.keyboard.press("ArrowUp");
    await expect(sheet).toHaveAttribute("data-snap", "half");
  });

  test("dragging the handle snaps the sheet", async ({ page }) => {
    await page.goto("/");
    const sheet = page.locator(".sheet");
    const handle = page.locator(".sheet__handle");
    const b = (await handle.boundingBox())!;
    const x = b.x + b.width / 2;
    const y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 150, { steps: 6 });
    await page.mouse.move(x, y - 300, { steps: 6 });
    await page.mouse.up();
    await expect(sheet).toHaveAttribute("data-snap", "full");
    await expect
      .poll(async () => Math.round((await sheet.boundingBox())!.height))
      .toBe(Math.round(844 * 0.92));

    const b2 = (await handle.boundingBox())!;
    const y2 = b2.y + b2.height / 2;
    await page.mouse.move(x, y2);
    await page.mouse.down();
    await page.mouse.move(x, y2 + 200, { steps: 6 });
    await page.mouse.move(x, y2 + 500, { steps: 6 });
    await page.mouse.up();
    await expect(sheet).toHaveAttribute("data-snap", "peek");
  });

  test("home content supports native scroll at half and full", async ({ page }) => {
    await page.goto("/");
    const content = page.locator(".sheet__content");
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
    await expect(content).toHaveCSS("overflow-y", "auto");
    await page.locator(".sheet__handle").click();
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");
    await expect(content).toHaveCSS("overflow-y", "auto");
  });

  test("at full, tapping the strip of map above the sheet drops the sheet to peek", async ({ page }) => {
    test.setTimeout(90_000);
    await page.route("**/api/routes/active*", (route) => route.fulfill({ json: { routes: [] } }));
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 60_000,
    });
    await expect(page.getByRole("button", { name: "Highlight lines" })).toBeVisible({
      timeout: 30_000,
    });
    const sheet = page.locator(".sheet");
    // data-snap changes at the start of the spring. The strip resizes at the end.
    const waitForSnap = async (snap: "peek" | "half" | "full") => {
      await expect(sheet).toHaveAttribute("data-snap", snap);
      await expect(page.locator(".shell")).not.toHaveAttribute("data-sheet-moving", "");
    };
    const strip = page.getByRole("button", { name: "Show the map" });
    await expect(strip).toHaveCount(0);
    await page.locator(".sheet__handle").click();
    await waitForSnap("full");
    await expect(strip).toBeVisible();

    // The strip covers the map above the sheet and leaves the right gutter (layers button) alone.
    await expect
      .poll(
        async () => {
          const sheetBox = (await sheet.boundingBox())!;
          const stripBox = (await strip.boundingBox())!;
          return Math.abs(stripBox.y + stripBox.height - sheetBox.y);
        },
        { timeout: 20_000 },
      )
      .toBeLessThanOrEqual(4);
    const stripBox = (await strip.boundingBox())!;
    const mapLayers = page.locator(".map-controls #layers-toggle");
    if ((await mapLayers.count()) > 0) {
      const layersX = await mapLayers.evaluate((el) => el.getBoundingClientRect().left);
      expect(stripBox.x + stripBox.width).toBeLessThanOrEqual(layersX);
    }
    await strip.click();
    await waitForSnap("peek");
    await expect(strip).toHaveCount(0);

    // The layers button still works at full.
    await page.locator(".sheet__handle").click();
    await waitForSnap("half");
    await page.locator(".sheet__handle").click();
    await waitForSnap("full");
    const layersBtn = page.locator(".where-to-row__tools").getByRole("button", {
      name: "Highlight lines",
      exact: true,
    });
    await layersBtn.click();
    await expect(layersBtn).toHaveAttribute("aria-expanded", "true");
    await waitForSnap("half");
  });

  test("/map redirects to / and keeps the map", async ({ page }) => {
    await page.goto("/map?zoom=14");
    await expect(page).toHaveURL(/\/\?zoom=14$/);
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-zoom", "14", {
      timeout: 20_000,
    });
  });

  test("detail views show a back arrow and keep the same map", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
    const host = page.locator(".network-map-host");
    await expect(host.locator(".maplibregl-canvas")).toBeAttached({ timeout: 20_000 });
    await host.evaluate((el) => {
      (el as HTMLElement & { __same?: boolean }).__same = true;
    });
    await page.locator(".shell").evaluate(() => {
      history.pushState({}, "", "/stop/200535");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
    await expect(
      host.evaluate((el) => (el as HTMLElement & { __same?: boolean }).__same === true),
    ).resolves.toBe(true);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("desktop: 400px sidebar, map fills the rest, controls on the right", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    const sheet = page.locator(".sheet");
    await expect(sheet).toHaveAttribute("data-snap", "sidebar");
    await expect(page.getByRole("button", { name: "Show the map" })).toHaveCount(0);
    const box = (await sheet.boundingBox())!;
    expect(Math.round(box.width)).toBe(400);
    expect(Math.round(box.height)).toBe(800);
    await expect(page.locator(".sheet__handle")).toHaveCount(0);

    await page.evaluate(() => {
      const map = (
        document.querySelector(".network-map-host") as HTMLElement & {
          __maplibreMap?: { rotateTo(deg: number, options?: { duration?: number }): void };
        }
      ).__maplibreMap;
      map?.rotateTo(40, { duration: 0 });
    });
    const locate = (await homeLocationButton(page).boundingBox())!;
    const zoomIn = (await page.getByRole("button", { name: "Zoom in" }).boundingBox())!;
    const layers = (await page.getByRole("button", { name: "Highlight lines" }).boundingBox())!;
    const compass = (await page.getByRole("button", { name: "Reset map to north" }).boundingBox())!;
    for (const b of [zoomIn, compass, layers]) expect(b.x).toBeGreaterThan(1280 - 120);
    expect(locate.x).toBeLessThan(500);
    expect(compass!.y).toBeLessThan(zoomIn!.y + 2);
    expect(zoomIn!.y).toBeGreaterThan(compass!.y + compass!.height - 2);
    expect(layers!.y).toBeGreaterThan(zoomIn!.y + zoomIn!.height - 2);

    // Moving the camera (a stop pick) keeps targets clear of the sidebar (+ label inset).
    await page.locator(".sheet").evaluate(() => {
      history.pushState({}, "", "/stop/200535");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect
      .poll(
        () =>
          host.evaluate(
            (el) =>
              (el as HTMLElement & { __maplibreMap?: { getPadding(): { left: number } } })
                .__maplibreMap?.getPadding().left,
          ),
        { timeout: 15_000 },
      )
      .toBe(DESKTOP_SIDEBAR_MAP_LEFT_PAD_PX);
  });

  test("desktop: sidebar footer sticks to bottom when content is short", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const sheet = page.locator(".sheet");
    const footer = page.locator(".home-footer");
    await expect(sheet).toHaveAttribute("data-snap", "sidebar");
    await expect(footer).toBeVisible();

    const sheetBox = (await sheet.boundingBox())!;
    const footerBox = (await footer.boundingBox())!;
    const bottomGap = sheetBox.y + sheetBox.height - (footerBox.y + footerBox.height);
    expect(bottomGap).toBeGreaterThanOrEqual(16);
    expect(bottomGap).toBeLessThanOrEqual(32);
  });
});
