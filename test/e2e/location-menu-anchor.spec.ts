import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { chooseMyLocation, homeLocationButton } from "./helpers/home-location";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

async function waitForMenuAlignedToButton(page: import("@playwright/test").Page) {
  await page.waitForFunction(() => {
    const btn = document.querySelector(".where-to-row__tools .locate-dock__btn");
    const menu = document.getElementById("location-menu");
    if (!btn || !menu) return false;
    const br = btn.getBoundingClientRect();
    const mr = menu.getBoundingClientRect();
    const desktop = window.matchMedia("(min-width: 1024px)").matches;
    if (desktop) {
      const beside = Math.abs(mr.left - (br.right + 4)) < 6;
      const alignedY = Math.abs(mr.top - br.top) < 6;
      return beside && alignedY;
    }
    const above = mr.bottom <= br.top + 8;
    const below = mr.top >= br.bottom - 8;
    return (above || below) && Math.abs(mr.right - br.right) < 4;
  });
}

async function expectMenuItemsHitTest(page: import("@playwright/test").Page) {
  const menu = page.locator("#location-menu");
  await expect(menu).toBeVisible();
  for (const name of [/^(Use my location|Reset to my location)$/, /Downtown hub/, "Set custom location"]) {
    const item = menu.getByRole("menuitem", { name });
    await expect(item).toBeVisible();
    const box = (await item.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const probe = await page.evaluate(
      ([px, py]) => {
        const hit = document.elementFromPoint(px, py);
        return {
          text: hit?.closest<HTMLElement>("[role=menuitem]")?.innerText ?? "",
          hit: hit?.tagName ?? "none",
        };
      },
      [x, y],
    );
    expect(probe.text.length, `elementFromPoint missed ${String(name)}`).toBeGreaterThan(0);
  }
}

async function expectMenuAnchoredToButton(page: import("@playwright/test").Page) {
  const button = homeLocationButton(page);
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const btnBox = (await button.boundingBox())!;
  const menuBox = (await menu.boundingBox())!;
  const desktop = await page.evaluate(() => window.matchMedia("(min-width: 1024px)").matches);
  if (desktop) {
    expect(Math.abs(menuBox.x - (btnBox.x + btnBox.width + 4))).toBeLessThan(6);
    expect(Math.abs(menuBox.y - btnBox.y)).toBeLessThan(6);
    return;
  }
  const below = menuBox.y >= btnBox.y + btnBox.height - 4;
  const above = menuBox.y + menuBox.height <= btnBox.y + 4;
  expect(below || above).toBe(true);
  expect(Math.abs(menuBox.x + menuBox.width - (btnBox.x + btnBox.width))).toBeLessThan(4);
}

async function expectMenuClearOfLocationHeading(page: import("@playwright/test").Page) {
  const overlap = await page.evaluate(() => {
    const menu = document.getElementById("location-menu");
    const heading = document.querySelector(".arrivals-panel-body .state-block__msg");
    if (!menu || !heading) return false;
    const mr = menu.getBoundingClientRect();
    const hr = heading.getBoundingClientRect();
    return !(mr.bottom <= hr.top || mr.top >= hr.bottom || mr.right <= hr.left || mr.left >= hr.right);
  });
  expect(overlap, "location menu should not cover the Location is off heading").toBe(false);
}

async function expectMenuClearOfBusesStatus(page: import("@playwright/test").Page) {
  const overlap = await page.evaluate(() => {
    const menu = document.getElementById("location-menu");
    const status = document.querySelector(".shell-map__status");
    if (!menu || !status) return null;
    const mr = menu.getBoundingClientRect();
    const sr = status.getBoundingClientRect();
    return !(
      mr.bottom <= sr.top ||
      mr.top >= sr.bottom ||
      mr.right <= sr.left ||
      mr.left >= sr.right
    );
  });
  expect(overlap, "location menu should not cover the map buses status pill").toBe(false);
}

test.describe("location menu opens beside the home button", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("location off shows all three actions next to the button (mobile)", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.userLocation");
    });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });

    await homeLocationButton(page).click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: "Use my location" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /Downtown hub/ })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Set custom location" })).toBeVisible();
    await waitForMenuAlignedToButton(page);
    await expectMenuAnchoredToButton(page);
    await expectMenuItemsHitTest(page);

    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-mobile-off.png`,
      fullPage: false,
    });

    await homeLocationButton(page).click();
    await expect(page.locator("#location-menu")).toHaveCount(0);
    await page.getByRole("button", { name: /Resize panel/ }).click();
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");
    const locate = homeLocationButton(page);
    if ((await locate.getAttribute("aria-expanded")) !== "true") {
      await locate.click();
    }
    await expect(page.locator("#location-menu")).toBeVisible();
    await waitForMenuAlignedToButton(page);
    await expectMenuAnchoredToButton(page);
    await expectMenuItemsHitTest(page);
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-mobile-full.png`,
      fullPage: false,
    });
  });

  test("buses status pill stays readable with menu open (mobile)", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.userLocation");
    });
    let requests = 0;
    await page.route("**/api/vehicles", (route) => {
      requests++;
      return route.fulfill({
        json: { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" },
      });
    });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => requests).toBeGreaterThanOrEqual(2);
    const status = page.locator(".shell-map__status");
    await expect(status).toContainText("Buses aren't on the map yet.");
    await homeLocationButton(page).click();
    await expect(page.locator("#location-menu")).toBeVisible();
    await waitForMenuAlignedToButton(page);
    await expectMenuClearOfBusesStatus(page);
    const statusText = await status.innerText();
    expect(statusText).toBe("Buses aren't on the map yet.");
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-mobile-buses-status-after.png`,
      fullPage: false,
    });
  });

  test("location off on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.userLocation");
    });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await homeLocationButton(page).click();
    await waitForMenuAlignedToButton(page);
    await expectMenuAnchoredToButton(page);
    await expectMenuClearOfLocationHeading(page);
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-desktop-off.png`,
      fullPage: false,
    });
  });

  test("desktop denied GPS shows a full-width locate message", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.userLocation");
      const error = { code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError;
      navigator.geolocation.getCurrentPosition = (_ok, no) => no?.(error);
      navigator.geolocation.watchPosition = (_ok, no) => {
        no?.(error);
        return 0;
      };
    });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await chooseMyLocation(page);
    const msg = page.getByText("Turn on location to center the map.");
    await expect(msg).toBeVisible();
    const box = (await msg.boundingBox())!;
    expect(box.width).toBeGreaterThan(200);
    await expect(msg).toHaveCSS("white-space", "nowrap");
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-desktop-denied.png`,
      fullPage: false,
    });
  });

  test("stored location shows reset label and hub menu (desktop)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: 40.7128,
          lon: -74.006,
          at: new Date().toISOString(),
          source: "hub",
          label: "Downtown hub",
        }),
      );
    });
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });

    await homeLocationButton(page).click();
    await expect(page.getByRole("menuitem", { name: "Reset to my location" })).toBeVisible();
    await expect(page.locator(".locate-menu__sub")).toHaveCSS("white-space", "nowrap");
    await waitForMenuAlignedToButton(page);
    await expectMenuAnchoredToButton(page);

    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-desktop-hub.png`,
      fullPage: false,
    });
  });
});