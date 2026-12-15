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

  test("open, filter lines, clear: the URL never changes", async ({ page }) => {
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
    const toggle = page.locator("#layers-toggle");
    const panel = page.getByRole("group", { name: "Map layers" });

    await expect(panel).toHaveCount(0);
    await toggle.click();
    await expect(panel).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    for (const label of ["All", "To Manhattan", "To Staten Island", "Inactive lines"]) {
      const pill = panel.getByRole("button", { name: label, exact: true });
      const box = (await pill.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      const wrapped = await pill.evaluate(
        (el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
      );
      expect(wrapped).toBe(false);
    }

    // A legend tap opens the line filter in the Layers card's place.
    await panel.getByRole("button", { name: /^Filter lines, all lines shown/ }).click();
    const picker = page.getByRole("group", { name: "Filter lines" });
    await expect(picker).toBeVisible();
    await expect(panel).toHaveCount(0);
    const sim22 = picker.getByRole("button", { name: "SIM22", exact: true });
    const sim8 = picker.getByRole("button", { name: "SIM8", exact: true });
    const box = (await sim22.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);

    await sim22.click();
    await sim8.click();
    await expect(sim22).toHaveAttribute("aria-pressed", "true");
    await expect(host).toHaveAttribute("data-line-filter", "SIM8,SIM22");
    await sim8.click();
    await expect(host).toHaveAttribute("data-line-filter", "SIM22");
    await expect(page).toHaveURL(/\/$/);

    // Escape steps back to the Layers card, which now says what is filtered.
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(panel).toBeVisible();
    await expect(
      panel.getByRole("button", { name: /^Filter lines, sim22 only shown/ }),
    ).toBeFocused();
    await panel.getByRole("button", { name: "Show all lines" }).click();
    await expect(host).toHaveAttribute("data-line-filter", "");
    await expect(page).toHaveURL(/\/$/);

    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
  });

  test("opening and closing the panel and the line filter keeps the current view", async ({ page }) => {
    await page.goto("/stop/200535");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await page.locator("#layers-toggle").click();
    const panel = page.getByRole("group", { name: "Map layers" });
    await panel.getByRole("button", { name: "Close layers" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(/\/stop\/200535$/);
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
    await page.locator("#layers-toggle").click();
    await panel.getByRole("button", { name: /^Filter lines/ }).click();
    const picker = page.getByRole("group", { name: "Filter lines" });
    await picker.getByRole("button", { name: "SIM22", exact: true }).click();
    await picker.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL(/\/stop\/200535$/);
    // The backdrop closes everything.
    await page
      .getByRole("button", { name: "Close map layers" })
      .click({ position: { x: 12, y: 12 } });
    await expect(panel).toHaveCount(0);
    await expect(picker).toHaveCount(0);
  });

  test("Show Live Buses hides and restores the bus markers", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".bus-marker")).toHaveCount(1, { timeout: 20_000 });
    await page.locator("#layers-toggle").click();
    const toggle = page.getByRole("switch", { name: "Show Live Buses" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(page.locator(".bus-marker")).toHaveCount(0);
    await toggle.click();
    await expect(page.locator(".bus-marker")).toHaveCount(1);
  });

  test("direction rows do not overlap at common mobile heights", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({ json: { vehicles: [], routes: [] } }),
    );
    for (const height of [812, 740, 667, 567]) {
      await page.setViewportSize({ width: 375, height });
      await page.goto("/");
      await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
        timeout: 20_000,
      });
      await page.locator("#layers-toggle").click();
      const pills = page.locator(".layers-direction__pill");
      await expect(pills).toHaveCount(4);
      const rects = await pills.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        }),
      );
      const row1Bottom = Math.max(rects[0].bottom, rects[1].bottom, rects[2].bottom);
      expect(rects[3].top).toBeGreaterThanOrEqual(row1Bottom - 0.5);
      const switchBox = (await page.getByRole("switch", { name: "Show Live Buses" }).boundingBox())!;
      expect(switchBox.y + switchBox.height).toBeLessThanOrEqual(rects[0].top + 0.5);
      const linesTop = (
        await page.locator(".layers-panel__lines").boundingBox()
      )!;
      expect(rects[3].bottom).toBeLessThanOrEqual(linesTop.y + 0.5);
      await page.getByRole("button", { name: "Close layers" }).click();
    }
  });

  test("home location and layers stay in the sheet chrome and clear of overlap", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: 40.6149,
          lon: -74.1345,
          at: new Date().toISOString(),
          source: "gps",
        }),
      );
    });
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    const tools = page.locator(".where-to-row__tools");
    const locate = tools.getByRole("button", { name: "Location options" });
    const layers = tools.getByRole("button", { name: "Map layers" });
    const sheet = page.locator(".sheet");
    for (const snap of ["half", "full"] as const) {
      if (snap === "full") {
        await page.getByRole("button", { name: /Resize panel/ }).click();
      }
      await expect(sheet).toHaveAttribute("data-snap", snap);
      const lb = (await layers.boundingBox())!;
      const l = (await locate.boundingBox())!;
      expect(l.x + l.width).toBeLessThanOrEqual(lb.x + 0.5);
    }
  });
});
