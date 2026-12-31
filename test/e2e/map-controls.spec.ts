import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { showFavoritesOnly } from "./helpers/filters";

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

test.describe("map controls column", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
  });

  test("map chrome has no SimBus wordmark pill", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(page.locator(".floating-bar__brand")).toHaveCount(0);
    await expect(page.locator(".floating-bar__home")).toHaveCount(0);
    await expect(page.locator(".home-map-brand")).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/route/SIM1");
    await expect(page.locator(".floating-bar__brand")).toHaveCount(0);
    await expect(page.locator(".floating-bar__home")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Go home" })).toBeVisible();
    // Nothing starred yet, so there is nothing for the favorites button to do.
    await expect(page.getByRole("button", { name: "Show only my favorite lines" })).toHaveCount(0);
  });

  test("location-off home keeps actions in the sheet viewport", async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await context.clearPermissions();
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.userLocation");
      const error = { code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError;
      navigator.geolocation.getCurrentPosition = (_ok, no) => {
        no?.(error);
      };
      navigator.geolocation.watchPosition = (_ok, no) => {
        no?.(error);
        return 0;
      };
    });
    await page.goto("/");
    await expect(page.getByText("Find your bus.")).toBeVisible({ timeout: 10_000 });
    const actions = page.locator(".state-block");
    await expect(actions.getByRole("button", { name: "Show buses near me" })).toBeInViewport();
    await expect(actions.getByRole("button", { name: "I’m in Manhattan" })).toBeInViewport();
    await expect(actions.getByRole("button", { name: "Search for a place" })).toBeInViewport();
  });

  test("location-off with favorites mode scrolls to every action", async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await context.clearPermissions();
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.userLocation");
      localStorage.setItem("st.favoriteRoutes", JSON.stringify(["SIM8", "SIM1"]));
      const error = { code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError;
      navigator.geolocation.getCurrentPosition = (_ok, no) => no?.(error);
      navigator.geolocation.watchPosition = (_ok, no) => {
        no?.(error);
        return 0;
      };
    });
    await page.goto("/");
    await expect(page.getByText("Find your bus.")).toBeVisible({ timeout: 10_000 });
    await showFavoritesOnly(page);
    await expect(page.getByTestId("favorites-only-filter-note")).toBeVisible();
    await expect(page.locator(".sheet__content.sheet__content--scroll")).toBeVisible();
    const search = page.locator(".state-block").getByRole("button", {
      name: "Search for a place",
    });
    await search.scrollIntoViewIfNeeded();
    await expect(search).toBeInViewport();
  });

  test("zoom pill visible on desktop, hidden on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const host = page.locator(".network-map-host");
    await expect(host).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });

    const pill = page.getByTestId("map-zoom-pill");
    await expect(pill).toBeVisible();
    await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
    await expect(page.locator(".maplibregl-ctrl-zoom-in")).toHaveCount(0);

    await page.setViewportSize({ width: 375, height: 812 });
    await expect(pill).toBeHidden();
  });

  test("compass appears after rotate and hides after reset", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.waitForFunction(
      () =>
        Boolean(
          (document.querySelector(".network-map-host") as MapHost | null)?.__maplibreMap
            ?.loaded(),
        ),
      { timeout: 20_000 },
    );

    const compass = page.getByRole("button", { name: "Reset map to north" });
    await expect(compass).toHaveCount(0);

    await page.evaluate(() => {
      const map = (document.querySelector(".network-map-host") as MapHost).__maplibreMap!;
      map.rotateTo(48, { duration: 0 });
    });
    await expect(compass).toBeVisible();

    await compass.click();
    await expect
      .poll(() => compass.count())
      .toBe(0);
  });

  test("the map turns but never tilts", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.waitForFunction(
      () =>
        Boolean(
          (document.querySelector(".network-map-host") as MapHost | null)?.__maplibreMap
            ?.loaded(),
        ),
      { timeout: 20_000 },
    );
    const view = () =>
      page.evaluate(() => {
        const map = (document.querySelector(".network-map-host") as MapHost).__maplibreMap!;
        return { turned: Math.abs(map.getBearing()) > 5, pitch: map.getPitch() };
      });

    // Right-drag sideways and up: the usual turn-and-tilt gesture.
    await page.mouse.move(800, 500);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(950, 300, { steps: 10 });
    await page.mouse.up({ button: "right" });
    await expect.poll(view).toEqual({ turned: true, pitch: 0 });

    // Shift+Up tilts by default.
    await page.locator(".network-map-host canvas").focus();
    await page.keyboard.press("Shift+ArrowUp");
    await page.waitForTimeout(500);
    expect((await view()).pitch).toBe(0);
  });

  test("home sheet chrome keeps location and layers beside search at every snap", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(() => {
      localStorage.setItem("st.favoriteRoutes", JSON.stringify(["SIM8"]));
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
    const sheet = page.locator(".sheet");
    const favorites = page.getByRole("button", { name: "Show only my favorite lines", exact: true });
    const location = page.getByTestId("home-location-control").getByRole("button", {
      name: "Location options",
    });
    const layers = page.locator(".where-to-row__tools").getByRole("button", {
      name: "Highlight lines",
      exact: true,
    });

    await expect(location).toBeVisible();
    await expect(layers).toBeVisible();
    await expect(favorites).toBeVisible();

    await page.getByRole("button", { name: /Resize panel/ }).click();
    await expect(sheet).toHaveAttribute("data-snap", "full");
    await expect(location).toBeVisible();
    await expect(layers).toBeVisible();
    await expect(favorites).toBeHidden();
    await expect(page.locator(".map-controls #layers-toggle")).toHaveCount(0);
  });
});
