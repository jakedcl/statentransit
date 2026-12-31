import { expect, test } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi, routeArrivalsPollBatchStatic } from "./helpers/mock-network-map-api";
import { cdpTouchSwipe } from "./helpers/sheet-cdp-touch";
import { touchSwipe } from "./helpers/sheet-touch";

const VIEWPORT = { width: 375, height: 812 };

async function mockHomeArrivals(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({
        lat: 40.6149,
        lon: -74.1345,
        at: new Date().toISOString(),
      }),
    );
  });
  await mockGtfsGeoNearbyStops(page, [
    {
      stopId: "200535",
      name: "VICTORY BLVD/MOUNTAINVIEW AV",
      lat: 40.6149,
      lon: -74.1345,
    },
    {
      stopId: "203614",
      name: "BROADWAY/E 13 ST",
      lat: 40.6155,
      lon: -74.135,
    },
  ]);
  await routeArrivalsPollBatchStatic(page, {
        "200535": {
          arrivals: [
            {
              routeShortName: "SIM3C",
              destinationName: "MIDTOWN",
              minutesAway: 5,
              vehicleRef: "a",
              trackingState: "live",
            },
          ],
          alerts: [],
        },
        "203614": { arrivals: [], alerts: [] },
      });
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
}

test.describe("sheet touch drag", () => {
  test.use({
    viewport: VIEWPORT,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });

  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
    await mockHomeArrivals(page);
    await page.route("**/api/health", (route) =>
      route.fulfill({ json: { fixtureMode: true } }),
    );
    await page.goto("/");
    await expect(page.locator(".maplibregl-canvas").first()).toBeAttached({
      timeout: 20_000,
    });
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({
      timeout: 15_000,
    });
  });

  const dragStarts = [
    { name: "handle", locator: ".sheet__handle" },
    { name: "search-row", locator: ".arrivals-panel-chrome" },
  ] as const;

  for (const start of dragStarts) {
    test(`upward touch drag from ${start.name} expands to full`, async ({ page }) => {
      const sheet = page.locator(".sheet");
      await expect(sheet).toHaveAttribute("data-snap", "half");
      const target = page.locator(start.locator).first();
      await expect(target).toBeVisible();
      const box = (await target.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await touchSwipe(page, x, y, x, y - 280, 8);
      await expect(sheet).toHaveAttribute("data-snap", "full");
    });
  }

  test("follows the finger by transform alone, then rests as a plain box", async ({ page }) => {
    const sheet = page.locator(".sheet");
    const read = () =>
      page.evaluate(() => {
        const el = document.querySelector<HTMLElement>(".sheet")!;
        const shell = document.querySelector<HTMLElement>(".shell")!;
        return {
          top: el.getBoundingClientRect().top,
          sheetH: shell.style.getPropertyValue("--sheet-h"),
          transform: el.style.transform,
          moving: "sheetMoving" in shell.dataset,
        };
      });
    await expect.poll(async () => (await read()).moving).toBe(false);
    const before = await read();

    const box = (await page.locator(".sheet__handle").boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", ty?: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: ty === undefined ? [] : [{ x, y: ty }],
      });
    await touch("touchStart", y);
    for (let d = 20; d <= 200; d += 20) await touch("touchMove", y - d);

    // Even a large first step costs only the small drag threshold.
    await expect.poll(async () => before.top - (await read()).top).toBeGreaterThan(194);
    const during = await read();
    expect(before.top - during.top).toBeLessThanOrEqual(201);
    // Writing --sheet-h restyles every bus on the map, so it must wait for the landing.
    await expect(sheet).toHaveAttribute("data-dragging", "");
    expect(during.sheetH).toBe(before.sheetH);

    await touch("touchMove", y - 260);
    await touch("touchEnd");
    await expect(sheet).toHaveAttribute("data-snap", "full");
    await expect.poll(async () => (await read()).moving).toBe(false);
    const after = await read();
    await expect(sheet).not.toHaveAttribute("data-dragging");
    expect(after.transform).toBe("");
    expect(after.sheetH).not.toBe(before.sheetH);
  });

  test("an upward swipe on short content expands the sheet", async ({ page }) => {
    await page.addStyleTag({ content: ".arrivals-panel-body { display: none }" });
    const content = page.locator(".sheet__content");
    expect(await content.evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0);
    await cdpTouchSwipe(page, 180, 720, 180, 460);
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");
  });

  test("a short fast flick from full stops halfway", async ({ page }) => {
    const handle = page.locator(".sheet__handle");
    await handle.click();
    await expect(page.locator("[data-sheet-moving]")).toHaveCount(0);
    const box = (await handle.boundingBox())!;
    await touchSwipe(page, 150, box.y + 10, 150, box.y + 80, 3, 8);
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
  });

  test("sideways motion leaves the sheet in place on a narrow phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const handle = page.locator(".sheet__handle");
    const box = (await handle.boundingBox())!;
    await touchSwipe(page, 60, box.y + 10, 260, box.y - 100, 4);
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test("going back returns to where the list was", async ({ page }) => {
    await page.locator(".sheet__handle").click();
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");
    await expect(page.locator("[data-sheet-moving]")).toHaveCount(0);
    const banner = page.locator(".arrivals-panel-body .ui-banner");
    await expect(banner).toBeVisible();
    // Two short cards do not fill the sheet; make sure there is something to scroll.
    await page.addStyleTag({ content: ".stop-card--arrivals { min-height: 700px }" });

    const content = page.locator("#main");
    // Scroll and tap in one go, so the page changes before the browser reports the scroll.
    const before = await content.evaluate((el) => {
      el.scrollTop = 240;
      const card = el.querySelectorAll(".stop-card--arrivals")[1]!;
      const top = Math.round(card.getBoundingClientRect().top);
      card.querySelector<HTMLElement>(".stop-card__title-link")!.click();
      return top;
    });
    await expect(page).toHaveURL(/\/stop\//);
    expect(await content.evaluate((el) => el.scrollTop)).toBe(0);

    await page.goBack();
    await expect(banner).toBeVisible();
    await expect(page.locator("[data-sheet-moving]")).toHaveCount(0);
    // The same card is in the same place, not just roughly as far down.
    const place = () =>
      page
        .locator(".stop-card--arrivals")
        .nth(1)
        .evaluate((el) => Math.round(el.getBoundingClientRect().top));
    await expect.poll(place).toBe(before);
    await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBe(240);
  });

  test("flick down from handle snaps to peek", async ({ page }) => {
    const sheet = page.locator(".sheet");
    const handle = page.locator(".sheet__handle");
    await handle.click();
    await expect(sheet).toHaveAttribute("data-snap", "full");
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await touchSwipe(page, x, y, x, y + 360, 4);
    await expect(sheet).toHaveAttribute("data-snap", "peek");
  });

  test("drag on refresh control does not trigger refresh", async ({ page }) => {
    const sheet = page.locator(".sheet");
    const refresh = page
      .locator(".nearby-stops button[aria-label='Refresh arrivals']")
      .first();
    const box = (await refresh.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const calls: string[] = [];
    page.on("request", (req) => {
      if (
        req.url().includes("/api/live/board") ||
        req.url().includes("/api/stops/monitoring")
      ) {
        calls.push(req.url());
      }
    });
    const before = calls.length;
    await cdpTouchSwipe(page, x, y, x, y - 180);
    await expect(sheet).toHaveAttribute("data-snap", "half");
    expect(calls.length).toBe(before);
  });

  test("at full with content at scroll top, pull down moves sheet", async ({ page }) => {
    const sheet = page.locator(".sheet");
    const handle = page.locator(".sheet__handle");
    await handle.click();
    await expect(sheet).toHaveAttribute("data-snap", "full");
    const content = page.locator(".sheet__content");
    await content.evaluate((el) => {
      el.scrollTop = 0;
    });
    const chrome = page.locator(".arrivals-panel-chrome");
    const box = (await chrome.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    // Far enough that the nearest snap point is below full whatever the release speed.
    await cdpTouchSwipe(page, x, y, x, y + 260, { steps: 18, delayMs: 28 });
    await expect(sheet).not.toHaveAttribute("data-snap", "full");
    const after = await sheet.getAttribute("data-snap");
    expect(after === "half" || after === "peek").toBe(true);
  });
});