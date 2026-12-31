import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const VIEWPORTS = [
  { width: 375, height: 567 },
  { width: 375, height: 667 },
  { width: 375, height: 812 },
] as const;

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

test.describe("planner layers control", () => {
  async function openPlanner(page: import("@playwright/test").Page, context: import("@playwright/test").BrowserContext) {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 40.6149, longitude: -74.1345 });
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (route) =>
      route.fulfill({ json: { scheduleReliable: true, fixtureMode: true } }),
    );
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({ json: { vehicles: [], feedStatus: "ok" } }),
    );
  }

  for (const size of VIEWPORTS) {
    test(`full sheet keeps layers clear of from and to at ${size.width}x${size.height}`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize(size);
      await openPlanner(page, context);
      await page.goto("/plan?to=1");
      await page.waitForSelector("#trip-end", { timeout: 30_000 });
      await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");

      const layers = page.locator(".sheet__header-tools").getByRole("button", {
        name: "Highlight lines",
        exact: true,
      });
      await expect(layers).toBeVisible();
      await expect(page.locator(".map-controls #layers-toggle")).toHaveCount(0);
      await expect(page.locator(".plan-locate-slot button")).toBeVisible();

      // One read for all four: the sheet is still sliding up, so boxes measured one at a
      // time are from different moments and can look like they overlap.
      const boxes = await layers.evaluate((button) => {
        const rect = (el: Element | null) => {
          if (!el) throw new Error("planner control missing");
          const { x, y, width, height } = el.getBoundingClientRect();
          return { x, y, width, height };
        };
        return {
          layers: rect(button),
          from: rect(document.querySelector(".plan-field-from .search-field")),
          to: rect(document.querySelector(".plan-field-to .search-field")),
          locate: rect(document.querySelector(".plan-locate-slot button")),
        };
      });
      expect(boxes.layers.height).toBeGreaterThanOrEqual(44);
      expect(boxes.layers.width).toBeGreaterThanOrEqual(44);

      expect(rectsOverlap(boxes.layers, boxes.from)).toBe(false);
      expect(rectsOverlap(boxes.layers, boxes.to)).toBe(false);
      expect(rectsOverlap(boxes.layers, boxes.locate)).toBe(false);
    });
  }

  test("bus-load status in sheet header stays clear of layers at 375x567", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 567 });
    await openPlanner(page, context);
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({
        json: { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" },
      }),
    );
    await page.goto("/plan");
    await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 30_000 });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const status = page.locator(".sheet__header .shell-map__status--in-sheet");
    await expect(status).toContainText("Buses aren't on the map yet.");
    const layers = page.locator(".sheet__header-tools").getByRole("button", {
      name: "Highlight lines",
      exact: true,
    });
    const statusBox = (await status.boundingBox())!;
    const layersBox = (await layers.boundingBox())!;
    expect(rectsOverlap(statusBox, layersBox)).toBe(false);
  });
});