import { expect, test } from "@playwright/test";

test.describe("welcome landing", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("first-time visitor at / sees the welcome screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.locator(".welcome-brand .brand-wordmark__name")).toHaveText("SIMBUS");
    await expect(page.locator(".welcome-brand .brand-wordmark__live")).toHaveText("Live");
    await expect(page.locator(".welcome-headline")).toBeVisible();
    await expect(page.locator(".welcome-app-preview img")).toBeVisible();
    await expect(page.locator(".welcome-cta-bar").getByRole("button", { name: "Show buses near me" })).toBeVisible();
    await expect(page.locator(".shell-map")).toHaveCount(0);
  });

  test("returning visitor with welcome seen goes straight to arrivals", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("st.welcomeSeen", "1");
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "SimBus", level: 1 })).toHaveCount(0);
    await expect(page.locator(".panel-brand-row .brand-wordmark__name")).toBeVisible();
  });

  test("desktop welcome uses a two-column hero without sticky dock", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/welcome");
    await expect(page.locator(".welcome-cta-bar--dock")).toBeHidden();
    await expect(page.locator(".welcome-cta-bar--hero")).toBeVisible();
    await expect(page.locator(".welcome-hero")).toBeVisible();
    const overlap = await page.evaluate(() => {
      const dock = document.querySelector(".welcome-cta-bar--dock");
      const benefits = document.querySelector(".welcome-benefits");
      if (!benefits || dock) return false;
      const br = benefits.getBoundingClientRect();
      return br.bottom <= window.innerHeight + 2;
    });
    expect(overlap).toBe(true);
  });

  test("/welcome is always reachable", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("st.welcomeSeen", "1");
    });
    await page.goto("/welcome");
    await expect(page.locator(".welcome-brand .brand-wordmark__name")).toHaveText("SIMBUS");
    await expect(page.locator(".welcome-brand .brand-wordmark__live")).toHaveText("Live");
    await expect(
      page.getByRole("heading", {
        name: "Know exactly when your express bus is coming",
      }),
    ).toBeVisible();
  });
});