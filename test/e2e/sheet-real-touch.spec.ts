import { expect, test, type Page } from "@playwright/test";
import { cdpTouchFlick, cdpTouchSwipe } from "./helpers/sheet-cdp-touch";
import { mockNetworkMapApi, routeArrivalsPollBatch } from "./helpers/mock-network-map-api";

const VIEWPORT = { width: 375, height: 812 };
const NOW = () => new Date().toISOString();

const stop = (stopId: string, name: string) => ({
  stopId,
  name,
  lat: 40.6,
  lon: -74.1,
  dropOffOnly: false,
});

const TO_CITY = Array.from({ length: 24 }, (_, i) =>
  stop(`10${i}`, `STOP ${i + 1} ST/${i + 1} AV`),
);

async function installTouchMovePreventProbe(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __sheetTouchMovePrevented: number }).__sheetTouchMovePrevented =
      0;
    const content = document.querySelector(".sheet__content");
    content?.addEventListener(
      "touchmove",
      (e) => {
        if (e.defaultPrevented) {
          (window as unknown as { __sheetTouchMovePrevented: number })
            .__sheetTouchMovePrevented += 1;
        }
      },
      { capture: true, passive: true },
    );
  });
}

async function preventedTouchMoves(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as { __sheetTouchMovePrevented: number })
        .__sheetTouchMovePrevented ?? 0,
  );
}

async function mockRouteSIM30(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
    localStorage.setItem("statentransit.commuteDirection", "to_city");
    sessionStorage.removeItem("statentransit.directionManualOverride");
  });
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  const emptyVehicles = {
    asOf: NOW(),
    fetchedAt: NOW(),
    source: "fixture",
    routes: [],
    vehicles: [],
    feedStatus: "ok",
  };
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: emptyVehicles }));
  await page.route("**/api/network/vehicles", (route) => route.fulfill({ json: emptyVehicles }));
  await page.route("**/api/routes/active*", (route) =>
    route.fulfill({ json: { routes: [] } }),
  );
  await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
  await page.route("**/api/routes/SIM30/layout", (route) =>
    route.fulfill({
      json: {
        route: "SIM30",
        directions: [
          { directionId: 0, directionLabel: "To Manhattan", stops: TO_CITY },
          { directionId: 1, directionLabel: "To Staten Island", stops: TO_CITY },
        ],
      },
    }),
  );
  await page.route("**/api/routes/SIM30/vehicles", (route) =>
    route.fulfill({
      json: {
        lineRef: "MTA NYCT_SIM30",
        responseTimestamp: NOW(),
        fetchedAt: NOW(),
        alerts: [],
        vehicles: [],
      },
    }),
  );
}

async function mockHomeArrivals(page: Page) {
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
  const { mockGtfsGeoNearbyStops } = await import("./helpers/mock-network-map-api");
  const routes = [
    "SIM3C", "SIM1", "SIM33", "SIM34", "SIM3", "SIM3X", "SIM4", "SIM4X", "SIM4C", "SIM22",
    "SIM1C", "SIM33C", "SIM8", "SIM8X", "SIM9", "SIM10", "SIM11", "SIM15", "SIM16", "SIM17",
    "SIM18", "SIM23", "SIM24", "SIM25",
  ];
  const stops = routes.map((route, i) => ({
    stopId: String(200535 + i),
    name: `VICTORY BLVD / ${i + 1} AV`,
    lat: 40.6149 + i * 0.0003,
    lon: -74.1345,
  }));
  await mockGtfsGeoNearbyStops(page, stops, "to_city",
    Object.fromEntries(stops.map((s, i) => [s.stopId, routes[i]])));
  await routeArrivalsPollBatch(page, () =>
    Object.fromEntries(
      stops.map((s, i) => [
        s.stopId,
        {
          arrivals: [{
            routeShortName: routes[i],
            destinationName: "MIDTOWN",
            minutesAway: 5,
            vehicleRef: String(i),
            trackingState: "live",
          }],
          alerts: [],
        },
      ]),
    ),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
}

async function expandSheetToFull(page: Page) {
  const handle = page.locator(".sheet__handle");
  await handle.click();
  await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full", {
    timeout: 15_000,
  });
  await page.waitForTimeout(200);
}

async function contentSwipePoint(page: Page) {
  const content = page.locator(".sheet__content");
  const box = (await content.boundingBox())!;
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height * 0.55,
    content,
  };
}

test.describe("sheet real touch (CDP)", () => {
  test.describe.configure({ retries: process.env.CI ? 2 : 0 });
  test.use({
    viewport: VIEWPORT,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });

  test.beforeEach(async ({ page }) => {
    await mockNetworkMapApi(page);
  });

  for (const view of ["home", "route"]) {
    for (const snap of ["half", "full"]) {
      test(`${view} at ${snap} keeps scrolling after touch release`, async ({ page }) => {
        if (view === "home") await mockHomeArrivals(page);
        else await mockRouteSIM30(page);
        await page.goto(view === "home" ? "/" : "/route/SIM30");
        const row = view === "home" ? ".stop-card--arrivals" : ".route-timeline__stop";
        await expect(page.locator(row).first()).toBeVisible();
        if (snap === "full") await expandSheetToFull(page);
        if (view === "home") {
          await expect(page.locator(".stop-card--arrivals")).toHaveCount(24, {
            timeout: 20_000,
          });
        }
        const { x, y, content } = await contentSwipePoint(page);
        const minScrollRange = snap === "full" ? 120 : 250;
        await expect
          .poll(() => content.evaluate((el) => el.scrollHeight - el.clientHeight), {
            timeout: 20_000,
          })
          .toBeGreaterThan(minScrollRange);
        await installTouchMovePreventProbe(page);
        await cdpTouchFlick(page, x, y, x, y - 180);
        await expect
          .poll(() => content.evaluate((el) => el.scrollTop), { timeout: 12_000 })
          .toBeGreaterThan(0);
        await expect(page.locator(".sheet")).toHaveAttribute("data-snap", snap);
        expect(await preventedTouchMoves(page)).toBe(0);
      });
    }
  }

  test("pulling down at the top of Nearby stops collapses half to peek", async ({ page }) => {
    await mockHomeArrivals(page);
    await page.goto("/");
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
    const { x, y } = await contentSwipePoint(page);
    await cdpTouchSwipe(page, x, y, x, y + 180);
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "peek");
  });

  test("slow pull down at scroll top collapses home full sheet", async ({ page }) => {
    await mockHomeArrivals(page);
    await page.goto("/");
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({
      timeout: 15_000,
    });
    await expandSheetToFull(page);
    const { x, y, content } = await contentSwipePoint(page);
    await content.evaluate((el) => {
      el.scrollTop = 0;
    });
    await cdpTouchSwipe(page, x, y, x, y + 320, { steps: 22, delayMs: 32 });
    await expect(page.locator(".sheet")).not.toHaveAttribute("data-snap", "full", {
      timeout: 15_000,
    });
  });

  test("slow pull down at scroll top collapses route SIM30 full sheet", async ({
    page,
  }) => {
    await mockRouteSIM30(page);
    await page.goto("/route/SIM30");
    await expect(page.locator(".route-timeline__stop").first()).toBeVisible({
      timeout: 20_000,
    });
    await expandSheetToFull(page);
    const { x, y, content } = await contentSwipePoint(page);
    await content.evaluate((el) => {
      el.scrollTop = 0;
    });
    await cdpTouchSwipe(page, x, y, x, y + 320, { steps: 22, delayMs: 32 });
    await expect(page.locator(".sheet")).not.toHaveAttribute("data-snap", "full", {
      timeout: 15_000,
    });
  });

  test("slow pull down at scroll top collapses route SIM30 half sheet to peek", async ({
    page,
  }) => {
    await mockRouteSIM30(page);
    await page.goto("/route/SIM30");
    await expect(page.locator(".route-timeline__stop").first()).toBeVisible({
      timeout: 20_000,
    });
    const sheet = page.locator(".sheet");
    await expect(sheet).toHaveAttribute("data-snap", "half");
    await expect(
      page.locator(".sheet__content.sheet__content--scroll"),
    ).toBeVisible();
    const { x, y, content } = await contentSwipePoint(page);
    await content.evaluate((el) => {
      el.scrollTop = 0;
    });
    await cdpTouchSwipe(page, x, y, x, y + 260, { steps: 18, delayMs: 28 });
    await expect(sheet).toHaveAttribute("data-snap", "peek");
  });

  test("handle drag still expands sheet with CDP touch", async ({ page }) => {
    await mockHomeArrivals(page);
    await page.goto("/");
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({
      timeout: 15_000,
    });
    const handle = page.locator(".sheet__handle");
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await cdpTouchSwipe(page, x, y, x, y - 260, { steps: 12, delayMs: 20 });
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");
  });
});