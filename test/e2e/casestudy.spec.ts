import { expect, test } from "@playwright/test";

test.describe("/casestudy", () => {
  test("direct load shows the research page without the map shell", async ({ page }) => {
    await page.goto("/casestudy");
    await expect(page.getByRole("heading", { level: 1, name: /SIM bus history/i })).toBeVisible();
    await expect(page.locator(".shell-map")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Learned holiday model/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /casestudy/i })).toHaveCount(0);
  });

  test("refresh keeps the route (SPA fallback)", async ({ page }) => {
    await page.goto("/casestudy");
    await page.reload();
    await expect(page).toHaveURL(/\/casestudy$/);
    await expect(page.getByRole("heading", { name: /How much AI helped/i })).toBeVisible();
  });

  test("fits narrow viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/casestudy");
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 2);
  });
});