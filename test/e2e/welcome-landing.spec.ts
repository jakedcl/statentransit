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

  test("counts buses from the live feed, and shows nothing when it is down", async ({ page }) => {
    let feed: Record<string, unknown> = { feedStatus: "ok", vehicles: Array(35).fill({ route: "SIM1" }) };
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: feed }));
    await page.goto("/welcome");
    await expect(page.locator(".welcome-live-pill")).toHaveText("35 SIM buses running now");

    feed = { feedStatus: "operator_failed", error: "feed_unavailable", vehicles: [] };
    const answered = page.waitForResponse("**/api/vehicles");
    await page.reload();
    await answered;
    await expect(page.locator(".welcome-headline")).toBeVisible();
    await expect(page.locator(".welcome-live-pill")).toHaveCount(0);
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
    await expect(page.locator(".welcome-app-preview img")).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator(".welcome-benefits")).toBeInViewport({ ratio: 0.99 });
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
        name: "Know when your Staten Island bus or ferry is coming",
      }),
    ).toBeVisible();
    await expect(page.locator(".welcome-footer__trust")).toContainText(
      "not run by the MTA, NYC DOT, or NYC Ferry",
    );
  });
});