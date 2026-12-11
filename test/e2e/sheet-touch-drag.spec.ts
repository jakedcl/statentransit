import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { mockGtfsGeoNearbyStops } from "./helpers/mock-network-map-api";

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
  await page.route("**/api/stops/monitoring?*", (route) =>
    route.fulfill({
      json: {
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
      },
    }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
}

/**
 * Emit touch-typed pointer events (mobile emulation + hasTouch) on a fake clock.
 * The sheet turns the last ~200 ms of movement into a fling velocity on release. Events fired
 * in one synchronous burst can share a real timestamp (the browser's timer is coarse) and real
 * timers stretch under CI load, so the result would depend on machine speed. Here
 * `performance.now()` advances exactly `stepMs` per event, so the velocity is the same every run.
 */
async function touchSwipe(
  page: import("@playwright/test").Page,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  steps = 10,
  stepMs = 16,
) {
  await page.evaluate(
    ({ fromX, fromY, toX, toY, steps, stepMs }) => {
      const target = document.elementFromPoint(fromX, fromY);
      if (!target) throw new Error("no target at drag start");
      let clock = performance.now();
      (performance as { now: () => number }).now = () => clock;
      try {
        const emit = (type: string, x: number, y: number) => {
          clock += stepMs;
          target.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX: x,
              clientY: y,
              pointerId: 1,
              pointerType: "touch",
              isPrimary: true,
              buttons: type === "pointerup" ? 0 : 1,
            }),
          );
        };
        emit("pointerdown", fromX, fromY);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          emit(
            "pointermove",
            fromX + (toX - fromX) * t,
            fromY + (toY - fromY) * t,
          );
        }
        emit("pointerup", toX, toY);
      } finally {
        delete (performance as { now?: () => number }).now;
      }
    },
    { fromX, fromY, toX, toY, steps, stepMs },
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
    { name: "stop-card", locator: ".stop-card--arrivals" },
    { name: "refresh-button", locator: ".stop-card--arrivals button[aria-label='Refresh arrivals']" },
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
      .locator(".stop-card--arrivals button[aria-label='Refresh arrivals']")
      .first();
    const box = (await refresh.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const calls: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/stops/monitoring")) calls.push(req.url());
    });
    const before = calls.length;
    await touchSwipe(page, x, y, x, y - 240, 8);
    await expect(sheet).toHaveAttribute("data-snap", "full");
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
    await touchSwipe(page, x, y, x, y + 260, 13);
    await expect(sheet).not.toHaveAttribute("data-snap", "full");
    const after = await sheet.getAttribute("data-snap");
    expect(after === "half" || after === "peek").toBe(true);
  });
});