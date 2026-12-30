import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { chooseMyLocation, homeLocationButton } from "./helpers/home-location";
import { mockNetworkMapApi, stubLiveBoardVehicles } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = process.env.ARTIFACT_DIR ?? "/opt/cursor/artifacts";

async function mockLocationDenied(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
    const error = { code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError;
    navigator.geolocation.getCurrentPosition = (_ok, no) => no?.(error);
    navigator.geolocation.watchPosition = (_ok, no) => {
      no?.(error);
      return 0;
    };
  });
}

async function waitForMenuAlignedToButton(page: Page) {
  await page.waitForFunction(() => {
    const tools = document.querySelector(".where-to-row__tools");
    const menu = document.getElementById("location-menu");
    const search = document.getElementById("where-to");
    if (!tools || !menu || !search) return false;
    if (!menu.closest(".where-to-dropdown")) return false;
    const tr = tools.getBoundingClientRect();
    const mr = menu.getBoundingClientRect();
    const sr = search.getBoundingClientRect();
    // reveal-shortcut starts at translateY(-6px). getBoundingClientRect
    // includes that transform, so the 8px search gap reads ~6.3px until
    // the 150ms open animation finishes.
    const animating = menu.getAnimations({ subtree: true }).some(
      (animation) => animation.playState === "running" || animation.playState === "pending",
    );
    if (animating) return false;
    return (
      Math.abs(mr.left - sr.left) < 2 &&
      Math.abs(mr.right - tr.right) < 2 &&
      Math.abs(mr.top - sr.bottom - 8) < 0.5
    );
  });
}

async function expectMenuItemsHitTest(page: Page) {
  const menu = page.locator("#location-menu");
  await expect(menu).toBeVisible();
  for (const name of ["Use my location", /Downtown Manhattan/, "Pick another spot"]) {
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

async function expectMenuAnchoredToButton(page: Page) {
  const button = homeLocationButton(page);
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const btnBox = (await button.boundingBox())!;
  await expect
    .poll(async () => {
      const search = (await page.locator("#where-to").boundingBox())!;
      const tools = (await page.locator(".where-to-row__tools").boundingBox())!;
      const latestMenu = (await menu.boundingBox())!;
      expect(await menu.evaluate((el) => Boolean(el.closest(".where-to-dropdown")))).toBe(true);
      expect(latestMenu.x).toBeCloseTo(search.x, 0);
      expect(latestMenu.x + latestMenu.width).toBeCloseTo(tools.x + tools.width, 0);
      expect(latestMenu.y).toBeGreaterThanOrEqual(btnBox.y + btnBox.height - 1);
      return latestMenu.y - (search.y + search.height);
    })
    .toBeCloseTo(8, 0);
}

async function expectMenuClearOfSelector(page: Page, selector: string, label: string) {
  const overlap = await page.evaluate((sel) => {
    const menu = document.getElementById("location-menu");
    const el = document.querySelector(sel);
    if (!menu || !el) return null;
    const mr = menu.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    return !(
      mr.bottom <= er.top ||
      mr.top >= er.bottom ||
      mr.right <= er.left ||
      mr.left >= er.right
    );
  }, selector);
  if (overlap === null) return;
  expect(overlap, `location menu should not cover ${label}`).toBe(false);
}

async function expectMenuClearOfLocationHeading(page: Page) {
  await expectMenuClearOfSelector(
    page,
    ".arrivals-panel-body .state-block__msg",
    'the "Find your bus" heading',
  );
}

async function expectMenuClearOfLocationDetail(page: Page) {
  await expectMenuClearOfSelector(
    page,
    ".arrivals-panel-body .state-block__detail",
    'the "See live times…" sentence',
  );
}

async function expectMenuClearOfBusesStatus(page: Page) {
  await expectMenuClearOfSelector(page, ".shell-map__status", "the map buses status pill");
}

async function expectMenuClearOfSheetActionButtons(page: Page) {
  const overlap = await page.evaluate(() => {
    const menu = document.getElementById("location-menu");
    if (!menu) return null;
    const mr = menu.getBoundingClientRect();
    const buttons = [
      ...document.querySelectorAll(".arrivals-panel-body .state-block__actions button"),
    ];
    if (!buttons.length) return null;
    for (const btn of buttons) {
      const br = btn.getBoundingClientRect();
      const hits = !(
        mr.bottom <= br.top ||
        mr.top >= br.bottom ||
        mr.right <= br.left ||
        mr.left >= br.right
      );
      if (hits) return true;
    }
    return false;
  });
  if (overlap === null) return;
  expect(overlap, "location menu should not cover sheet action buttons").toBe(false);
}

async function expectMobileMenuClearOfHomeCopy(page: Page) {
  await expectMenuClearOfLocationHeading(page);
  await expectMenuClearOfLocationDetail(page);
  await expectMenuClearOfSheetActionButtons(page);
  await expectMenuClearOfBusesStatus(page);
}

async function stubDelayedVehicleFailures(page: Page, delayMs: number) {
  return stubLiveBoardVehicles(page, {
    delayMs,
    feedStatus: "operator_failed",
    error: "feed_unavailable",
    vehicles: [],
  });
}

async function stubVehicleFeedFailures(page: Page) {
  return stubLiveBoardVehicles(page, {
    feedStatus: "operator_failed",
    error: "feed_unavailable",
    vehicles: [],
  });
}

async function openHomeMenuLocationOff(page: Page) {
  await mockLocationDenied(page);
  await mockNetworkMapApi(page);
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 20_000,
  });
  await expect(page.getByText("Find your bus.")).toBeVisible({ timeout: 10_000 });
  await expect(
    page.getByText("See live times at the stops around you."),
  ).toBeVisible();
  await homeLocationButton(page).click();
  await expect(page.locator("#location-menu")).toBeVisible();
  await waitForMenuAlignedToButton(page);
  await expectMenuAnchoredToButton(page);
  await expectMenuItemsHitTest(page);
}

test.describe("location menu stays anchored to the home controls", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("location off shows all three actions next to the button (mobile)", async ({ page }) => {
    await openHomeMenuLocationOff(page);
    await expectMobileMenuClearOfHomeCopy(page);

    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-mobile-off-375x812.png`,
      fullPage: false,
    });

  });

  test("mobile 375x667 location off keeps sheet copy and buttons readable", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await openHomeMenuLocationOff(page);
    await expectMobileMenuClearOfHomeCopy(page);
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-mobile-off-375x667.png`,
      fullPage: false,
    });
  });

  test("buses status pill stays readable with menu open (mobile 375x812)", async ({ page }) => {
    await mockLocationDenied(page);
    await mockNetworkMapApi(page);
    const vehicles = await stubVehicleFeedFailures(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await expect(page.getByText("Find your bus.")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => vehicles.requests).toBeGreaterThanOrEqual(1);
    const status = page.locator(".shell-map__status");
    await expect(status).toContainText("Buses aren't on the map yet.");
    await homeLocationButton(page).click();
    await expect(page.locator("#location-menu")).toBeVisible();
    await waitForMenuAlignedToButton(page);
    await expectMenuAnchoredToButton(page);
    await expectMenuItemsHitTest(page);
    await expectMobileMenuClearOfHomeCopy(page);
    const statusText = await status.innerText();
    expect(statusText).toBe("Buses aren't on the map yet.");
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-mobile-buses-status-375x812.png`,
      fullPage: false,
    });
  });

  for (const height of [812, 667]) {
    test(`menu repositions when buses pill appears after open (${375}x${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height });
      await mockLocationDenied(page);
      await mockNetworkMapApi(page);
      const vehicles = await stubDelayedVehicleFailures(page, 500);
      const menuClicked = page.goto("/").then(() =>
        page.locator('[data-testid="home-location-control"] button').click(),
      );
      await menuClicked;
      await expect(page.locator("#location-menu")).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
        timeout: 20_000,
      });
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect.poll(() => vehicles.requests).toBeGreaterThanOrEqual(1);
      const status = page.locator(".shell-map__status");
      await expect(status).toContainText("Buses aren't on the map yet.", { timeout: 20_000 });
      await waitForMenuAlignedToButton(page);
      await expectMobileMenuClearOfHomeCopy(page);
      mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: `${ARTIFACT_DIR}/location-menu-mobile-delayed-pill-375x${height}.png`,
        fullPage: false,
      });
    });
  }

  test("buses status pill on short mobile 375x667", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await mockLocationDenied(page);
    await mockNetworkMapApi(page);
    const vehicles = await stubVehicleFeedFailures(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    await expect(page.getByText("Find your bus.")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => vehicles.requests).toBeGreaterThanOrEqual(1);
    await expect(page.locator(".shell-map__status")).toContainText("Buses aren't on the map yet.");
    await homeLocationButton(page).click();
    await expect(page.locator("#location-menu")).toBeVisible();
    await waitForMenuAlignedToButton(page);
    await expectMenuAnchoredToButton(page);
    await expectMenuItemsHitTest(page);
    await expectMobileMenuClearOfHomeCopy(page);
    await page.screenshot({
      path: `${ARTIFACT_DIR}/location-menu-mobile-buses-status-375x667.png`,
      fullPage: false,
    });
  });

  test("location off on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockLocationDenied(page);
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
    await expect(page.getByRole("menuitem", { name: "Use my location" })).toBeVisible();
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