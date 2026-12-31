import { expect, test } from "@playwright/test";

async function pageScrollTop(page: import("@playwright/test").Page) {
  return page.evaluate(() => document.scrollingElement?.scrollTop ?? document.documentElement.scrollTop);
}

test.describe("/casestudy", () => {
  test("direct load shows the research page without the map shell", async ({ page }) => {
    await page.goto("/casestudy");
    await expect(page.getByRole("heading", { level: 1, name: /SIM bus history/i })).toBeVisible();
    await expect(page.getByText(/Staten Island Ferry times from the NYC DOT schedule/)).toBeVisible();
    await expect(page.getByText(/NYC Ferry times from NYC Ferry/)).toBeVisible();
    await expect(page.locator(".shell-map")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /One ML experiment/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /casestudy/i })).toHaveCount(0);
  });

  test("refresh keeps the route (SPA fallback)", async ({ page }) => {
    await page.goto("/casestudy");
    await page.reload();
    await expect(page).toHaveURL(/\/casestudy$/);
    await expect(page.getByRole("heading", { name: /AI — honest read/i })).toBeVisible();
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

  test("holiday labels show full names on phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/casestudy");
    const dayAfter = page.getByText("Day after Thanksgiving", { exact: true });
    await dayAfter.scrollIntoViewIfNeeded();
    await expect(dayAfter).toBeVisible();
    const clipped = await dayAfter.evaluate((el) => {
      const style = getComputedStyle(el);
      return style.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth;
    });
    expect(clipped).toBe(false);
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

  test("mouse wheel scrolls the document", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/casestudy");
    await page.evaluate(() => {
      (document.scrollingElement ?? document.documentElement).scrollTop = 0;
    });
    const before = await pageScrollTop(page);
    await page.mouse.move(500, 360);
    await page.mouse.wheel(0, 900);
    await expect.poll(async () => pageScrollTop(page)).toBeGreaterThan(before + 80);
  });

  test("touch swipe scrolls the document", async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    await page.goto(`${baseURL}/casestudy`);
    await page.waitForSelector("html.casestudy-doc");
    await page.evaluate(() => {
      (document.scrollingElement ?? document.documentElement).scrollTop = 0;
    });
    const before = await pageScrollTop(page);
    const { width, height } = page.viewportSize()!;
    const x = Math.round(width / 2);
    const cdp = await context.newCDPSession(page);
    const steps = 12;
    const yStart = Math.round(height * 0.78);
    const yEnd = Math.round(height * 0.22);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y: yStart }],
    });
    for (let i = 1; i <= steps; i += 1) {
      const y = Math.round(yStart + ((yEnd - yStart) * i) / steps);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => pageScrollTop(page)).toBeGreaterThan(before + 60);
    await context.close();
  });
});