import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { waitE2eMapPaddingReady } from "./helpers/map-viewport-padding";

test.describe("mobile map attribution", () => {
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
    await waitE2eMapPaddingReady(page);
  });

  test("collapsed (i) is 44px, above sheet, toggles on tap", async ({ page }) => {
    const attrib = page.locator("details.maplibregl-ctrl-attrib");
    await expect(attrib).toHaveClass(/maplibregl-compact/);
    await expect(attrib).not.toHaveClass(/maplibregl-compact-show/);

    const toggle = attrib.locator(".maplibregl-ctrl-attrib-button");
    const sheet = page.locator(".sheet");

    const layout = await page.evaluate(() => {
      const attribEl = document.querySelector("details.maplibregl-ctrl-attrib");
      const summary = attribEl?.querySelector(".maplibregl-ctrl-attrib-button");
      const sheetEl = document.querySelector(".sheet");
      if (!attribEl || !summary || !sheetEl) return null;
      const a = attribEl.getBoundingClientRect();
      const s = summary.getBoundingClientRect();
      const sh = sheetEl.getBoundingClientRect();
      const bg = getComputedStyle(summary).backgroundRepeat;
      return {
        attribW: a.width,
        attribH: a.height,
        toggleW: s.width,
        toggleH: s.height,
        toggleBottom: s.bottom,
        sheetTop: sh.top,
        backgroundRepeat: bg,
      };
    });
    expect(layout).not.toBeNull();
    expect(layout!.attribW).toBeGreaterThanOrEqual(43);
    expect(layout!.attribH).toBeGreaterThanOrEqual(43);
    expect(layout!.toggleW).toBeGreaterThanOrEqual(43);
    expect(layout!.toggleH).toBeGreaterThanOrEqual(43);
    expect(layout!.backgroundRepeat).toBe("no-repeat");
    expect(layout!.toggleBottom).toBeLessThanOrEqual(layout!.sheetTop + 1);

    await toggle.click();
    await expect(attrib).toHaveClass(/maplibregl-compact-show/);

    await toggle.click();
    await expect(attrib).not.toHaveClass(/maplibregl-compact-show/);
    await expect(sheet).toHaveAttribute("data-snap", "half");
  });

  test("folds back when MapLibre re-expands it on its own, but not after you open it", async ({
    page,
  }) => {
    const attrib = page.locator("details.maplibregl-ctrl-attrib");
    await expect(attrib).not.toHaveClass(/maplibregl-compact-show/);

    // MapLibre rebuilds the compact control (style/source data, resize) as expanded.
    await attrib.evaluate((el) => {
      el.classList.add("maplibregl-compact-show");
      el.setAttribute("open", "");
    });
    await expect(attrib).not.toHaveClass(/maplibregl-compact-show/);

    // Once you open it, it stays open through the same kind of rebuild.
    await attrib.locator(".maplibregl-ctrl-attrib-button").click();
    await expect(attrib).toHaveClass(/maplibregl-compact-show/);
    await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: { fire(type: string): void };
      };
      host.__maplibreMap?.fire("resize");
    });
    await page.waitForTimeout(300);
    await expect(attrib).toHaveClass(/maplibregl-compact-show/);
  });
});