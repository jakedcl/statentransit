import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const VEHICLES = {
  asOf: new Date().toISOString(),
  fetchedAt: new Date().toISOString(),
  source: "fixture",
  routes: ["SIM22"],
  vehicles: [{ id: "bus-22", route: "SIM22", lat: 40.58, lon: -74.15, directionId: 0 }],
};

test.describe("layers panel", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
    await page.route("**/api/vehicles", (route) => route.fulfill({ json: VEHICLES }));
  });

  test("open, pick a line, clear: the URL never changes", async ({ page }) => {
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    const toggle = page.getByRole("button", { name: "Map layers" });
    const panel = page.getByRole("group", { name: "Map layers" });

    await expect(panel).toHaveCount(0);
    await toggle.click();
    await expect(panel).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    const sim22 = panel.getByRole("button", { name: "Highlight SIM22 on the map" });
    const sim8 = panel.getByRole("button", { name: "Highlight SIM8 on the map" });
    const box = (await sim22.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);

    // A legend tap opens the route (stops list in the sheet), same as tapping the line.
    await sim22.click();
    await expect(page).toHaveURL(/\/route\/SIM22$/);
    await expect(host).toHaveAttribute("data-selected-route", "SIM22");
    await expect(sim22).toHaveAttribute("aria-pressed", "true");
    await expect(sim8).toHaveClass(/layers-line--dimmed/);
    await expect(panel).toBeVisible();

    await sim8.click();
    await expect(page).toHaveURL(/\/route\/SIM8$/);
    await expect(host).toHaveAttribute("data-selected-route", "SIM8");
    await sim8.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(host).toHaveAttribute("data-selected-route", "");

    await sim22.click();
    await panel.getByRole("button", { name: "Show all lines" }).click();
    await expect(host).toHaveAttribute("data-selected-route", "");
    await expect(page).toHaveURL(/\/$/);

    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
  });

  test("opening and closing the panel keeps the current view; a line tap opens that route", async ({ page }) => {
    await page.goto("/stop/200535");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Map layers" }).click();
    const panel = page.getByRole("group", { name: "Map layers" });
    await panel.getByRole("button", { name: "Close layers" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(/\/stop\/200535$/);
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
    await page.getByRole("button", { name: "Map layers" }).click();
    await panel.getByRole("button", { name: "Highlight SIM22 on the map" }).click();
    await expect(page).toHaveURL(/\/route\/SIM22$/);
  });

  test("Show Live Buses hides and restores the bus markers", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".bus-marker")).toHaveCount(1, { timeout: 20_000 });
    await page.getByRole("button", { name: "Map layers" }).click();
    const toggle = page.getByRole("switch", { name: "Show Live Buses" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(page.locator(".bus-marker")).toHaveCount(0);
    await toggle.click();
    await expect(page.locator(".bus-marker")).toHaveCount(1);
  });

  test("the locate button rides above the sheet and clear of the layers button", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    const locate = page.getByRole("button", { name: "Center map on your location" });
    const layers = page.getByRole("button", { name: "Map layers" });
    const sheet = page.locator(".sheet");
    for (const snap of ["half", "peek"]) {
      await expect(sheet).toHaveAttribute("data-snap", snap);
      await expect.poll(async () => {
        const l = (await locate.boundingBox())!;
        const s = (await sheet.boundingBox())!;
        return l.y + l.height <= s.y + 0.5;
      }).toBe(true);
      const lb = (await layers.boundingBox())!;
      const l = (await locate.boundingBox())!;
      expect(l.y).toBeGreaterThan(lb.y + lb.height);
      await page.locator(".sheet__handle").click();
      if (snap === "half") await page.locator(".sheet__handle").click();
    }
  });
});
