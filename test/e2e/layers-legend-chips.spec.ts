import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SIZES = [
  { width: 320, height: 568, minFont: 11, maxFont: 14, minChip: 24 },
  { width: 375, height: 812, minFont: 14, maxFont: 14.5, minChip: 36 },
  { width: 375, height: 567, minFont: 12, maxFont: 14, minChip: 26 },
  { width: 621, height: 952, minFont: 14, maxFont: 14.5, minChip: 36 },
  { width: 1280, height: 800, minFont: 15, maxFont: 15.5, minChip: 44 },
] as const;

for (const { width, height, minFont, maxFont, minChip } of SIZES) {
  test(`legend chips are round with readable labels at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Highlight lines", exact: true }).click();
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
      expect(Math.min(m.w, m.h)).toBeGreaterThanOrEqual(minChip - 0.6);
      expect(m.font).toBeGreaterThanOrEqual(minFont);
      expect(m.font).toBeLessThanOrEqual(maxFont);
    }
    const overflow = await chips.evaluateAll((els) =>
      els.filter((el) => {
        const label = el.querySelector(".route-pill__label") ?? el;
        return label.scrollWidth > el.clientWidth;
      }).length,
    );
    expect(overflow).toBe(0);
    const panel = page.getByRole("group", { name: "Highlight lines" });
    const fits = await panel.evaluate((el) => el.scrollHeight <= el.clientHeight + 1);
    expect(fits).toBe(true);
    await chips.first().click();
    await expect(panel.getByRole("button", { name: "Clear selection" })).toBeVisible();
    expect(await panel.evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const selectAll = panel.getByRole("button", { name: "Select all" });
    await selectAll.click();
    const picked = chips.and(page.locator('[aria-pressed="true"]'));
    await expect(picked).toHaveCount(metrics.length);
    await expect(selectAll).toHaveCount(0);
    await chips.last().click();
    await expect(picked).toHaveCount(metrics.length - 1);
    await expect(selectAll).toBeVisible();
    await panel.getByRole("button", { name: "Clear selection" }).click();
    await expect(picked).toHaveCount(0);
  });
}