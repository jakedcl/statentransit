import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

// The legend chips are circles at every width: a stretching grid cell with a fixed chip
// height used to turn them into ovals on wide panels, with tiny labels.
const SIZES = [
  { width: 375, height: 812, minFont: 12, maxFont: 12.5 },
  { width: 375, height: 567, minFont: 9.5, maxFont: 10 },
  { width: 621, height: 952, minFont: 14, maxFont: 14.5 },
  { width: 1280, height: 800, minFont: 14, maxFont: 14.5 },
];

for (const { width, height, minFont, maxFont } of SIZES) {
  test(`legend chips are round with readable labels at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Map layers", exact: true }).click();
    const chips = page.locator(".layers-panel__routes .layers-line");
    await expect(chips.first()).toBeVisible();
    const metrics = await chips.evaluateAll((els) =>
      els.map((el) => {
        const box = el.getBoundingClientRect();
        const label = el.querySelector(".route-pill__label") ?? el;
        return { w: box.width, h: box.height, font: parseFloat(getComputedStyle(label).fontSize) };
      }),
    );
    expect(metrics.length).toBeGreaterThanOrEqual(10);
    for (const m of metrics) {
      expect(Math.abs(m.w - m.h)).toBeLessThan(0.6);
      expect(m.font).toBeGreaterThanOrEqual(minFont);
      expect(m.font).toBeLessThanOrEqual(maxFont);
    }
    // A three-character label (33C) must sit inside its circle.
    const overflow = await chips.evaluateAll((els) =>
      els.filter((el) => {
        const label = el.querySelector(".route-pill__label") ?? el;
        return label.scrollWidth > el.clientWidth;
      }).length,
    );
    expect(overflow).toBe(0);
    const panel = page.getByRole("group", { name: "Map layers" });
    const fits = await panel.evaluate((el) => el.scrollHeight <= el.clientHeight + 1);
    expect(fits).toBe(true);
  });
}
