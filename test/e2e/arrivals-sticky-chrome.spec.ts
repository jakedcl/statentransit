import { test, expect } from "@playwright/test";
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
  await page.route("**/api/stops/nearby*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        commute: "to_city",
        stops: manyStops(),
      }),
    }),
  );
  await page.route("**/api/stops/monitoring?*", (route) => {
    const payload = Object.fromEntries(
      manyStops().map((s) => [s.stopId, monitoringPayload()]),
    );
    return route.fulfill({ json: payload });
  });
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

async function assertChromeFlushUnderHeader(page: import("@playwright/test").Page) {
  const header = page.locator(".st-header");
  const chrome = page.locator(".arrivals-panel-chrome");
  await expect(header).toBeVisible();
  await expect(chrome).toBeVisible();
  const headerBox = await header.boundingBox();
  const chromeBox = await chrome.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(chromeBox).not.toBeNull();
  const headerBottom = headerBox!.y + headerBox!.height;
  expect(Math.abs(chromeBox!.y - headerBottom)).toBeLessThan(2);
}

async function assertNoOverlapUnderChrome(page: import("@playwright/test").Page) {
  const chrome = page.locator(".arrivals-panel-chrome");
  const target = page.locator(".stop-card--arrivals").nth(1);
  await expect(chrome).toBeVisible();
  await expect(target).toBeVisible();
  const chromeBox = await chrome.boundingBox();
  const cardBox = await target.boundingBox();
  expect(chromeBox).not.toBeNull();
  expect(cardBox).not.toBeNull();
  const chromeBottom = chromeBox!.y + chromeBox!.height;
  expect(cardBox!.y).toBeGreaterThanOrEqual(chromeBottom - 1);
}

async function scrollArrivalsList(page: import("@playwright/test").Page, width: number) {
  if (width >= 1024) {
    await page.locator(".arrivals-panel-body").evaluate((el) => {
      el.scrollTop = 260;
    });
  } else {
    await page.evaluate(() => {
      window.scrollTo(0, 420);
    });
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
    if (width >= 1024) {
      await assertChromeFlushUnderHeader(page);
    }
    await scrollArrivalsList(page, width);
    if (width >= 1024) {
      await assertChromeFlushUnderHeader(page);
    } else {
      const chromeBox = await page.locator(".arrivals-panel-chrome").boundingBox();
      expect(chromeBox!.y).toBeLessThan(4);
    }
    await assertNoOverlapUnderChrome(page);
    await page.screenshot({
      path: `${ARTIFACT_DIR}/arrivals-sticky-chrome-${name}.png`,
      fullPage: false,
    });
  });
}