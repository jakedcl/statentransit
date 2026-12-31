import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { homeLocationButton } from "./helpers/home-location";

for (const width of [320, 1280]) {
  test(`nearby schedule preview and live reset at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 800 });
    await mockNetworkMapApi(page);
    await page.route("**/api/health", (route) => route.fulfill({ json: {
      fixtureMode: false, scheduleCoverageStart: "20261201", scheduleCoverageEnd: "20261231",
    } }));
    await page.route("**/api/routes/active?*", (route) => route.fulfill({ json: { routes: [] } }));
    await page.route("**/api/stops/monitoring?*", (route) => route.fulfill({ json: {} }));
    await page.addInitScript(() => {
      localStorage.setItem("statentransit.userLocation", JSON.stringify({
        lat: 40.712, lon: -74.0082, source: "hub", at: new Date().toISOString(),
      }));
    });
    await page.goto("/");
    const location = homeLocationButton(page);
    await location.click();
    await expect(page.locator(".where-to-dropdown #location-menu")).toBeVisible();
    await expect(page.locator(".locate-dock__float")).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: /Downtown/ })).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator("#location-menu")).toHaveCount(0);
    await expect(location).toBeFocused();
    const clock = page.getByRole("button", { name: "Choose date and time" });
    await clock.click();
    const picker = page.getByRole("dialog", { name: "Preview nearby arrivals" });
    await expect(page.locator(".where-to-dropdown #schedule-picker")).toBeVisible();
    await expect(page.locator(".locate-dock__float")).toHaveCount(0);
    await expect(picker.getByRole("button", { name: "Show schedule" })).toBeInViewport({ ratio: 1 });
    await expect(picker).toBeInViewport({ ratio: 1 });
    const apply = picker.getByRole("button", { name: "Show schedule" });
    await picker.getByLabel("Date", { exact: true }).fill("2027-01-01");
    await expect(apply).toBeDisabled();
    await picker.getByLabel("Date", { exact: true }).fill("2026-12-23");
    await picker.getByLabel("Time", { exact: true }).fill("17:00");
    const request = page.waitForRequest("**/api/stops/monitoring?*at=*");
    await apply.click();
    expect(new URL((await request).url()).searchParams.get("at")).toBe("2026-12-23T22:00:00.000Z");
    await expect(page.locator(".schedule-reset")).toContainText("Dec 23, 5:00 PM");
    const live = page.waitForRequest("**/api/live/board?*");
    await page.getByRole("button", { name: /Back to live/ }).click();
    await live;
    await expect(page.locator(".brand-wordmark__live")).toHaveText("Live");
  });
}
