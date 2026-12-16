import { expect, test } from "@playwright/test";

async function mockPlannerGeocode(page: import("@playwright/test").Page) {
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({
      json: { placeLabel: "St George", results: [], userOnStatenIsland: true },
    }),
  );
  await page.route(/\/api\/geocode\/stops/, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [] }),
    });
  });
  await page.route(/\/api\/geocode\?/, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            label: "33 SAWYER AVENUE, Staten Island, NY, USA",
            lat: 40.63367,
            lon: -74.1156,
            source: "geosearch",
          },
          {
            label: "33 SAWYER TERRACE, Staten Island, NY, USA",
            lat: 40.61,
            lon: -74.1,
            source: "geosearch",
          },
        ],
      }),
    });
  });
  await page.route("**/api/trip/plan?*", (route) =>
    route.fulfill({ json: { options: [], limits: {} } }),
  );
}

test.describe("trip planner search dismiss", () => {
  test("mobile keyboard blur keeps suggestions visible and tap selects", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockPlannerGeocode(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ lat: 40.643, lon: -74.074, at: new Date().toISOString() }),
      );
    });
    await page.goto("/plan");
    const to = page.getByLabel("To", { exact: true });
    await to.fill("33 sawyer");
    const listbox = page.getByRole("listbox", { name: "To suggestions" });
    await expect(listbox).toBeVisible({ timeout: 5000 });
    await expect(listbox.getByRole("option")).toHaveCount(2);

    await to.evaluate((el) => el.blur());

    await expect(listbox).toBeVisible();
    await listbox.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.getByRole("option", { name: /33 Sawyer Avenue/i }).click();
    await expect(to).toHaveValue(/33 Sawyer Avenue/i);
    await expect(listbox).toBeHidden();
  });

  test("Escape and outside click close suggestions", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockPlannerGeocode(page);
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ lat: 40.643, lon: -74.074, at: new Date().toISOString() }),
      );
    });
    await page.goto("/plan");
    const to = page.getByLabel("To", { exact: true });
    const listbox = page.getByRole("listbox", { name: "To suggestions" });

    await to.fill("33 sawyer");
    await expect(listbox).toBeVisible({ timeout: 5000 });

    await to.press("Escape");
    await expect(listbox).toBeHidden();
    await expect(to).toHaveValue("33 sawyer");

    await to.fill("33 sawyer");
    await expect(listbox).toBeVisible();
    const surface = page.locator(".plan-search-surface");
    const box = await surface.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height + 24);
    await expect(listbox).toBeHidden();
  });
});