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

  test("section 5 direction breakdown shows every metric on phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/casestudy");
    await expect(page.getByRole("heading", { name: /Schedule report sketch/i })).toBeVisible();
    const sketch = page.locator("section[aria-labelledby='cs-sketch']");
    const cards = sketch.locator(".cs-direction-cards");
    await cards.scrollIntoViewIfNeeded();
    await expect(cards.getByText("Later-stop lateness").first()).toBeVisible();
    await expect(cards.getByText(">5 min late").first()).toBeVisible();
    await expect(cards.getByText("8.31 min").first()).toBeVisible();
    await expect(cards.getByText("62.4%").first()).toBeVisible();
    const tableScroll = await sketch.locator(".cs-table--direction-desktop").evaluate((el) => {
      if (!el || getComputedStyle(el).display === "none") return 0;
      return el.scrollWidth - el.clientWidth;
    });
    expect(tableScroll).toBe(0);
  });
});