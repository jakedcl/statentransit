import { expect, test, type Page } from "@playwright/test";
import type { TripPlanOption } from "../../client/lib/types";
import {
  mockGtfsGeoNearbyStops,
  mockNetworkMapApi,
  NETWORK_MAP_LINES_JSON,
  stubLiveBoardVehicles,
} from "./helpers/mock-network-map-api";
import { waitForMapSettled, waitForNetworkMapLines } from "./helpers/network-map-ready";
import { jumpToWithMapPadding, waitE2eMapPaddingReady } from "./helpers/map-viewport-padding";
import { touchSwipe } from "./helpers/sheet-touch";
import { tapMapStop } from "./map-stop-tap";

type MapHost = HTMLElement & {
  __maplibreMap?: import("maplibre-gl").Map;
};

const HOME = { lat: 40.6149, lon: -74.1345 };
const BUS = { lat: 40.6162, lon: -74.1328 };
const STOP = { id: "203164", lat: 40.6146, lon: -74.1335 };

const vehicle = {
  id: "bus-stable-1",
  route: "SIM3C",
  lineRef: "MTA NYCT_SIM3C",
  directionId: 0,
  direction: "Midtown",
  lat: BUS.lat,
  lon: BUS.lon,
  bearing: 20,
  occupancy: null,
};

async function readCamera(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as MapHost & {
      dataset: DOMStringMap;
    };
    const map = host.__maplibreMap!;
    const c = map.getCenter();
    return {
      lat: c.lat,
      lon: c.lng,
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      anim: Number(host.dataset.cameraAnim ?? "0"),
    };
  });
}

function expectCameraClose(
  actual: { lat: number; lon: number; zoom: number; bearing: number },
  expected: { lat: number; lon: number; zoom: number; bearing: number },
) {
  expect(Math.abs(actual.lat - expected.lat)).toBeLessThan(0.0004);
  expect(Math.abs(actual.lon - expected.lon)).toBeLessThan(0.0004);
  expect(Math.abs(actual.zoom - expected.zoom)).toBeLessThan(0.08);
  expect(Math.abs(actual.bearing - expected.bearing)).toBeLessThan(1);
}

async function openHome(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().clearPermissions();
  await page.addInitScript((home) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...home, at: new Date().toISOString(), source: "gps" }),
    );
  }, HOME);
  await mockNetworkMapApi(page);
  await stubLiveBoardVehicles(page, { vehicles: [vehicle] });
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({
      json: {
        lineRef: "MTA NYCT_SIM3C",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        alerts: [],
        vehicles: [
          {
            vehicleRef: vehicle.id,
            routeShortName: "SIM3C",
            destinationName: "MIDTOWN",
            lat: BUS.lat,
            lon: BUS.lon,
            bearing: 20,
            directionId: 0,
            trackingState: "live",
          },
        ],
      },
    }),
  );
  await page.route("**/api/routes/*/layout", (route) =>
    route.fulfill({
      json: {
        route: "SIM3C",
        directions: [
          {
            directionId: 0,
            directionLabel: "To Manhattan",
            stops: [
              {
                stopId: STOP.id,
                name: "Victory Blvd / Mountainview Av",
                lat: STOP.lat,
                lon: STOP.lon,
                dropOffOnly: false,
              },
            ],
          },
        ],
      },
    }),
  );
  await page.goto("/");
  await waitForNetworkMapLines(page);
  await waitE2eMapPaddingReady(page);
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/);
  await waitForMapSettled(page);
}

test.describe("camera stays stable across open and close", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("tapping a visible live bus does not move the camera, and Back restores it", async ({
    page,
  }) => {
    await openHome(page);
    await jumpToWithMapPadding(page, BUS, 15);
    await waitForMapSettled(page);
    await expect(page.locator(".bus-marker").first()).toBeVisible();
    const before = await readCamera(page);

    await page.locator(".bus-marker").first().tap();
    await expect(page).toHaveURL(/\/route\/SIM3C\?bus=/);
    await waitForMapSettled(page);
    const opened = await readCamera(page);
    expectCameraClose(opened, before);
    expect(opened.anim - before.anim).toBeLessThanOrEqual(1);

    await page.locator(".sheet__back").tap();
    await expect(page).toHaveURL(/\/$/);
    await waitForMapSettled(page);
    const closed = await readCamera(page);
    expectCameraClose(closed, before);
  });

  test("opening and closing a stop keeps the previous camera", async ({ page }) => {
    await openHome(page);
    await jumpToWithMapPadding(page, STOP, 16);
    await waitForMapSettled(page);
    await page.waitForTimeout(400);
    const before = await readCamera(page);

    await tapMapStop(page, STOP.lat, STOP.lon);
    await expect(page).toHaveURL(/\/stop\//);
    await waitForMapSettled(page);
    const opened = await readCamera(page);
    expectCameraClose(opened, before);

    await page.locator(".sheet__back").tap();
    await expect(page).toHaveURL(/\/$/);
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), before);
  });

  test("browser Back from a route restores the camera from before the route opened", async ({
    page,
  }) => {
    await openHome(page);
    await jumpToWithMapPadding(page, BUS, 14);
    await waitForMapSettled(page);
    const before = await readCamera(page);

    await page.evaluate(() => {
      const a = document.createElement("a");
      a.href = "/route/SIM3C";
      a.textContent = "SIM3C";
      document.querySelector(".sheet__content")!.appendChild(a);
      a.click();
    });
    await expect(page).toHaveURL(/\/route\/SIM3C/);
    await waitForMapSettled(page);

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await waitForNetworkMapLines(page);
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), before);
  });

  test("opening a nearby stop card keeps the camera, and Back restores list scroll", async ({
    page,
  }) => {
    await openHome(page);
    await mockGtfsGeoNearbyStops(page, [
      { stopId: STOP.id, name: "Watchogue Rd / Frederick St", lat: STOP.lat, lon: STOP.lon },
    ]);
    await page.reload();
    await waitForNetworkMapLines(page);
    await waitE2eMapPaddingReady(page);
    await waitForMapSettled(page);
    await jumpToWithMapPadding(page, HOME, 14);
    await waitForMapSettled(page);
    const card = page.locator(".nearby-stops .stop-card__title-link").first();
    await expect(card).toBeVisible();
    const before = await readCamera(page);
    const scrollBefore = await page.locator("#main").evaluate((el) => el.scrollTop);

    await card.tap();
    await expect(page).toHaveURL(/\/stop\//);
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), before);

    await page.locator(".sheet__back").tap();
    await expect(page).toHaveURL(/\/$/);
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), before);
    expect(await page.locator("#main").evaluate((el) => el.scrollTop)).toBe(scrollBefore);
  });
});

const PLAN_START = { latitude: 40.741, longitude: -73.9897 };
const PLAN_END = { label: "College of Staten Island", lat: 40.608772, lon: -74.153263 };
const PLAN_TRIP: TripPlanOption = {
  routeShortName: "SIM33C",
  directionId: 0,
  patternId: "test",
  boardStopId: "1",
  boardStopName: "E 23 ST/BROADWAY",
  alightStopId: "2",
  alightStopName: "VICTORY BLVD/WILLOWBROOK PARK",
  boardLat: PLAN_START.latitude,
  boardLon: PLAN_START.longitude,
  alightLat: PLAN_END.lat,
  alightLon: PLAN_END.lon,
  walkToMinutes: 4,
  rideMinutesEstimate: 51,
  walkFromMinutes: 9,
  waitMinutes: 4,
  waitSource: "scheduled",
  totalMinutesEstimate: 68,
  nextArrivals: [],
  pathStopIds: ["1", "2"],
  pathCoords: [
    { lat: PLAN_START.latitude, lon: PLAN_START.longitude, name: "Board" },
    { lat: 40.677, lon: -74.003, name: "Via" },
    { lat: PLAN_END.lat, lon: PLAN_END.lon, name: "Alight" },
  ],
  walkToMeters: 200,
  walkFromMeters: 400,
};

async function mockPlanApis(page: Page) {
  await mockNetworkMapApi(page);
  await page.context().setGeolocation(PLAN_START);
  await page.context().grantPermissions(["geolocation"]);
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Flatiron", results: [] } }),
  );
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({ json: { results: [PLAN_END] } }),
  );
  await page.route("**/api/trip/plan?*", (route) =>
    route.fulfill({
      json: {
        options: [
          PLAN_TRIP,
          { ...PLAN_TRIP, routeShortName: "SIM31", totalMinutesEstimate: 78, pathCoords: [] },
        ],
      },
    }),
  );
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [] } }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: "2026-12-02T12:00:00.000Z",
        fetchedAt: "2026-12-02T12:00:00.000Z",
        source: "fixture",
        vehicles: [],
        routes: [],
      },
    }),
  );
}

async function chooseCollege(page: Page) {
  await page.getByLabel("To", { exact: true }).fill("College");
  await page.getByRole("option", { name: /college of staten island/i }).click();
}

async function tripClearsCard(page: Page) {
  const sheet = (await page.locator(".sheet").boundingBox())!;
  return page.evaluate((card) => {
    const host = document.querySelector<HTMLElement>(".network-map-host") as
      | (HTMLElement & { __maplibreMap?: import("maplibre-gl").Map })
      | null;
    if (host?.__maplibreMap?.isMoving()) return false;
    const box = host?.dataset.tripBox?.split(",").map(Number);
    if (!host || !box || box.length !== 4) return false;
    const [x0, y0, x1, y1] = box;
    const desktop = card.width < window.innerWidth;
    const hostLeft = host.getBoundingClientRect().left;
    const left = desktop && hostLeft < card.width - 2 ? card.width : 0;
    const bottom = desktop ? host.clientHeight : card.y;
    return x0 >= left && y0 >= 0 && x1 <= host.clientWidth && y1 <= bottom && y1 > y0;
  }, sheet);
}

async function readMapPaddingPair(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as MapHost & {
      __readMapPadding?: () => { top: number; right: number; bottom: number; left: number };
    };
    const map = host.__maplibreMap!;
    const pad = map.getPadding();
    return {
      map: {
        top: pad.top ?? 0,
        right: pad.right ?? 0,
        bottom: pad.bottom ?? 0,
        left: pad.left ?? 0,
      },
      read: host.__readMapPadding?.() ?? { top: 0, right: 0, bottom: 0, left: 0 },
    };
  });
}

test.describe("trip camera frames once", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("picking a trip moves the camera once, and a later pan survives a redraw", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockPlanApis(page);
    await page.goto("/plan");
    await waitForNetworkMapLines(page);
    await waitForMapSettled(page);
    const before = await readCamera(page);

    await chooseCollege(page);
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-trip-route", "SIM33C");
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
    await waitForMapSettled(page);
    const framed = await readCamera(page);
    expect(framed.anim - before.anim).toBe(1);
    await expect.poll(() => tripClearsCard(page), { timeout: 15_000 }).toBe(true);
    const pads = await readMapPaddingPair(page);
    expect(pads.map).toEqual(pads.read);

    await page.waitForTimeout(500);
    expect((await readCamera(page)).anim).toBe(framed.anim);

    await page.evaluate(() => {
      const host = document.querySelector(".network-map-host") as MapHost;
      host.__maplibreMap!.panBy([40, 30], { duration: 0 });
    });
    await waitForMapSettled(page);
    const panned = await readCamera(page);

    await page.getByRole("button", { name: /SIM33C/i }).click();
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), panned);
    expect((await readCamera(page)).anim).toBe(panned.anim);
  });

  test("late route lines redraw the trip without moving the camera", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockPlanApis(page);
    let releaseLines: (() => void) | undefined;
    const linesGate = new Promise<void>((resolve) => {
      releaseLines = resolve;
    });
    await page.route("**/data/network-lines-*.json", async (route) => {
      await linesGate;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: NETWORK_MAP_LINES_JSON,
      });
    });
    await page.goto("/plan");
    await chooseCollege(page);
    await expect(page.getByRole("button", { name: /SIM33C/i })).toBeVisible();
    releaseLines?.();
    await waitForNetworkMapLines(page);
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-trip-route", "SIM33C");
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
    await waitForMapSettled(page);
    const framed = await readCamera(page);
    await expect
      .poll(async () => page.locator(".network-map-host").getAttribute("data-trip-ride-max-seg-m"), {
        timeout: 15_000,
      })
      .not.toBeNull();
    await page.waitForTimeout(500);
    await waitForMapSettled(page);
    expectCameraClose(await readCamera(page), framed);
    expect((await readCamera(page)).anim).toBe(framed.anim);
  });

  test("the trip stays clear of the sheet at half and peek on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockPlanApis(page);
    await page.goto("/plan");
    await waitForNetworkMapLines(page);
    await chooseCollege(page);
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "half");
    await expect.poll(() => tripClearsCard(page), { timeout: 15_000 }).toBe(true);

    const handle = page.locator(".sheet__handle");
    const box = (await handle.boundingBox())!;
    await touchSwipe(page, box.x + box.width / 2, box.y + box.height / 2, box.x + box.width / 2, box.y + 280, 4);
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "peek");
    await waitForMapSettled(page);
    await expect.poll(() => tripClearsCard(page), { timeout: 15_000 }).toBe(true);
  });

  test("the trip stays clear of the sidebar on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockPlanApis(page);
    await page.goto("/plan");
    await waitForNetworkMapLines(page);
    await chooseCollege(page);
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-trip-route", "SIM33C");
    await waitForMapSettled(page);
    await expect.poll(() => tripClearsCard(page), { timeout: 15_000 }).toBe(true);
    const pads = await readMapPaddingPair(page);
    expect(pads.map).toEqual(pads.read);
  });
});
