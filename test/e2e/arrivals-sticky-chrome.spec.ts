import { test, expect } from "@playwright/test";
import { mockGtfsGeoNearbyStops, routeArrivalsPollBatch } from "./helpers/mock-network-map-api";
import type { NearbySimStop } from "../../client/lib/types";

const ARTIFACT_DIR = process.env.ARTIFACT_DIR ?? "/opt/cursor/artifacts";

function manyStops(): NearbySimStop[] {
  const base = {
    lat: 40.6149,
    lon: -74.1345,
    walkMinutes: 2,
    distanceMeters: 55,
    directionLabel: "To Manhattan",
  };
  return [
    { stopId: "200535", name: "VICTORY BLVD/MOUNTAINVIEW AV", ...base },
    {
      stopId: "203614",
      name: "VICTORY BLVD/MOUNTAINVIEW AV",
      ...base,
      distanceMeters: 120,
      walkMinutes: 4,
    },
    {
      stopId: "404197",
      name: "BROADWAY/E 13 ST",
      ...base,
      distanceMeters: 200,
      walkMinutes: 6,
    },
    {
      stopId: "404942",
      name: "E 23 ST/BROADWAY",
      ...base,
      distanceMeters: 280,
      walkMinutes: 8,
    },
    {
      stopId: "404240",
      name: "BROADWAY/CORTLANDT ST",
      ...base,
      distanceMeters: 360,
      walkMinutes: 10,
    },
  ];
}

function monitoringPayload() {
  return {
    arrivals: [4, 9, 14, 19, 24, 32]
      .map((minutesAway, index) => ({
        routeShortName: "SIM3C",
        destinationName: "MIDTOWN VIA N GANNON AV",
        minutesAway,
        vehicleRef: `sim3c-${index}`,
        trackingState: "live",
      }))
      .concat(
        [12, 28].map((minutesAway, index) => ({
          routeShortName: "SIM1",
          destinationName: "ELTINGVILLE TRANSIT CENTER",
          minutesAway,
          vehicleRef: `sim1-${index}`,
          trackingState: "live",
        })),
      ),
    alerts: [],
  };
}

async function mockArrivals(page: import("@playwright/test").Page) {
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false, scheduleReliable: true } }),
  );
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
  await mockGtfsGeoNearbyStops(
    page,
    manyStops().map((stop) => ({
      stopId: stop.stopId,
      name: stop.name,
      lat: stop.lat,
      lon: stop.lon,
    })),
  );
  await routeArrivalsPollBatch(page, () =>
    Object.fromEntries(manyStops().map((s) => [s.stopId, monitoringPayload()])),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        vehicles: [],
        routes: [],
      }),
    }),
  );
}

/** The search row is pinned to the top of the sheet's scroll area. */
async function assertChromeFlushUnderHeader(
  page: import("@playwright/test").Page,
  opts: { tolerance?: number } = {},
) {
  const tolerance = opts.tolerance ?? 2;
  const content = page.locator(".sheet__content");
  const chrome = page.locator(".arrivals-panel-chrome");
  await expect(content).toBeVisible();
  await expect(chrome).toBeVisible();
  // The sheet animates between snaps; wait for it to settle before measuring.
  await expect
    .poll(async () => {
      const contentBox = await content.boundingBox();
      const chromeBox = await chrome.boundingBox();
      if (!contentBox || !chromeBox) return Infinity;
      return Math.abs(chromeBox.y - contentBox.y);
    })
    .toBeLessThan(tolerance);
}

async function assertNoOverlapUnderChrome(page: import("@playwright/test").Page) {
  const chrome = page.locator(".arrivals-panel-chrome");
  const target = page.locator(".stop-card--arrivals").nth(1);
  await expect(chrome).toBeVisible();
  await expect(target).toBeVisible();
  await expect
    .poll(
      async () => {
        const chromeBox = await chrome.boundingBox();
        const cardBox = await target.boundingBox();
        if (!chromeBox || !cardBox) return -1;
        const chromeBottom = chromeBox.y + chromeBox.height;
        const fadeSlop = await chrome.evaluate((el) => {
          if (!el.classList.contains("arrivals-panel-chrome--scrolled")) return 0;
          // Taller coach brand row + bottom fade under the sticky search chrome.
          return Math.min(56, Math.round(el.offsetHeight * 0.14) + 24);
        });
        return cardBox.y - (chromeBottom - 1) + fadeSlop;
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThanOrEqual(0);
}

async function scrollArrivalsList(page: import("@playwright/test").Page, width: number) {
  const content = page.locator(".sheet__content");
  if (width < 1024) {
    // Exercise the sticky header with the full list visible.
    await page.locator(".sheet__handle").click();
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "full");
    await expect(page.locator(".sheet__content.sheet__content--scroll")).toBeVisible();
    await expect
      .poll(() => content.evaluate((el) => el.scrollHeight > el.clientHeight + 40))
      .toBe(true);
  }
  const targetScroll = async () =>
    content.evaluate((el) => {
      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      const target = Math.min(260, max);
      el.scrollTop = target;
      return { target, scrollTop: el.scrollTop };
    });
  if (width < 1024) {
    await expect
      .poll(
        async () => {
          const { target, scrollTop } = await targetScroll();
          return scrollTop >= target - 2;
        },
        { timeout: 15_000 },
      )
      .toBe(true);
  } else {
    await targetScroll();
  }
}

for (const { width, height, name } of [
  { width: 390, height: 844, name: "mobile-390" },
  { width: 1024, height: 800, name: "desktop-1024" },
  { width: 1280, height: 800, name: "desktop-1280" },
] as const) {
  test(`search chrome flush under header and covers list (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockArrivals(page);
    await page.goto("/");
    await page.waitForSelector(".arrivals-stop-list .stop-card--arrivals");
    await assertChromeFlushUnderHeader(page);
    await scrollArrivalsList(page, width);
    const flushTolerance = width >= 1024 ? 6 : 2;
    await assertChromeFlushUnderHeader(page, { tolerance: flushTolerance });
    await assertNoOverlapUnderChrome(page);
    await page.screenshot({
      path: `${ARTIFACT_DIR}/arrivals-sticky-chrome-${name}.png`,
      fullPage: false,
    });
  });
}