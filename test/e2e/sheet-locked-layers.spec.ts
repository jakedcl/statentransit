import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.describe("sheet locked while layers open", () => {
  test.use({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
  });

  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (route) =>
      route.fulfill({ json: { fixtureMode: false } }),
    );
    await page.route("**/api/vehicles", (route) =>
      route.fulfill({ json: { vehicles: [], routes: [] } }),
    );
    await page.goto("/");
    await expect(page.locator(".maplibregl-canvas").first()).toBeAttached({
      timeout: 20_000,
    });
  });

  test("touch drag on sheet handle does not change snap", async ({ page }) => {
    const sheet = page.locator(".sheet");
    await page.getByRole("button", { name: "Map layers" }).click();
    await expect(sheet).toHaveClass(/sheet--layers-locked/);
    await expect(sheet).toHaveAttribute("data-snap", "half");

    const handle = page.locator(".sheet__handle");
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.evaluate(
      ({ x, y }) => {
        const target = document.elementFromPoint(x, y)!;
        const emit = (type: string, cy: number) => {
          target.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX: x,
              clientY: cy,
              pointerId: 1,
              pointerType: "touch",
              isPrimary: true,
              buttons: type === "pointerup" ? 0 : 1,
            }),
          );
        };
        emit("pointerdown", y);
        emit("pointermove", y - 200);
        emit("pointerup", y - 200);
      },
      { x, y },
    );
    await expect(sheet).toHaveAttribute("data-snap", "half");
  });
});