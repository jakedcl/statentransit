import { expect, test, type Page } from "@playwright/test";
import type { TripPlanOption } from "../../client/lib/types";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const flatiron = { latitude: 40.741, longitude: -73.9897 };
const college = { label: "College of Staten Island", lat: 40.608772, lon: -74.153263 };
const trip: TripPlanOption = {
  routeShortName: "SIM33C", directionId: 0, patternId: "test",
  boardStopId: "1", boardStopName: "E 23 ST/BROADWAY",
  alightStopId: "2", alightStopName: "VICTORY BLVD/WILLOWBROOK PARK",
  boardLat: flatiron.latitude, boardLon: flatiron.longitude,
  alightLat: college.lat, alightLon: college.lon,
  walkToMinutes: 4, rideMinutesEstimate: 51, walkFromMinutes: 9,
  waitMinutes: 4,
  waitSource: "scheduled",
  totalMinutesEstimate: 68,
  nextArrivals: [],
  pathStopIds: ["1", "2"],
  pathCoords: [
    { lat: flatiron.latitude, lon: flatiron.longitude, name: "Board" },
    { lat: 40.677, lon: -74.003, name: "Via" },
    { lat: college.lat, lon: college.lon, name: "Alight" },
  ],
};

async function openPlan(page: Page) {
  await mockNetworkMapApi(page);
  await page.context().setGeolocation(flatiron);
  await page.context().grantPermissions(["geolocation"]);
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Flatiron", results: [] } }),
  );
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({ json: { results: [college] } }),
  );
  await page.route("**/api/trip/plan?*", (route) => route.fulfill({ json: {
    options: [trip, {
      ...trip, routeShortName: "SIM31", totalMinutesEstimate: 78, pathCoords: [],
    }],
  } }));
  await page.route("**/api/routes/*/vehicles", (route) => route.fulfill({ json: {
    vehicles: [{
      trackingState: "live",
      routeShortName: "SIM33C",
      directionId: 0,
      lat: 40.681,
      lon: -74.004,
      vehicleRef: "MTA NYCT_1234",
      nextStopId: "1",
    }],
  } }));
  await page.route("**/api/vehicles", (route) => route.fulfill({
    json: {
      asOf: "2026-12-02T12:00:00.000Z",
      fetchedAt: "2026-12-02T12:00:00.000Z",
      source: "fixture",
      vehicles: [{
        route: "SIM33C",
        lineRef: "MTA NYCT_SIM33C",
        directionId: 0,
        lat: 40.681,
        lon: -74.004,
        bearing: null,
        occupancy: null,
        id: "MTA NYCT_1234",
        nextStopId: "1",
        direction: null,
      }],
      routes: ["SIM33C"],
    },
  }));
  await page.goto("/plan");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("Flatiron");
}

/**
 * The fitted trip sits inside the part of the shared map that no card covers:
 * below the floating bar, left of the sidebar (desktop) or above the sheet (mobile).
 */
async function routeIsClearOfCard(page: Page) {
  const sheet = await page.locator(".sheet").boundingBox();
  return page.evaluate((card) => {
    type Host = HTMLElement & {
      __readMapPadding?: () => { top: number; right: number; bottom: number; left: number };
    };
    const host = document.querySelector<Host>(".network-map-host");
    const box = host?.dataset.tripBox?.split(",").map(Number);
    if (!host || !box || box.length !== 4) return false;
    const [x0, y0, x1, y1] = box;
    const pad = host.__readMapPadding?.() ?? { top: 0, right: 0, bottom: 0, left: 0 };
    const hostRect = host.getBoundingClientRect();
    let bottom = host.clientHeight - pad.bottom;
    // Phone sheet top can lag measured bottom padding by a frame during snap changes.
    if (card && card.width >= window.innerWidth - 2) {
      bottom = Math.min(bottom, card.y - hostRect.top);
    }
    return (
      x0 >= pad.left &&
      y0 >= pad.top &&
      x1 <= host.clientWidth - pad.right &&
      y1 <= bottom &&
      y1 > y0
    );
  }, sheet);
}

async function chooseCollege(page: Page) {
  await page.getByLabel("To", { exact: true }).fill("College");
  await page.getByRole("option", { name: /college of staten island/i }).click();
}

test("desktop planner lives in the sidebar and fits each selected route on the shared map", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPlan(page);
  const map = page.locator(".network-map-host.maplibregl-map");
  await expect(map.locator("canvas.maplibregl-canvas")).toBeVisible();
  await expect(map).not.toHaveAttribute("data-trip-route", /.+/);
  const sheetBox = (await page.locator(".sheet").boundingBox())!;
  expect(Math.abs(sheetBox.width - 400)).toBeLessThanOrEqual(1);
  // No embedded map any more: the planner is just the card.
  await expect(page.locator(".sheet .maplibregl-map")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(800);

  await chooseCollege(page);
  await expect(map).toHaveAttribute("data-trip-route", "SIM33C");
  await expect.poll(async () => map.locator(".bus-marker").count(), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => routeIsClearOfCard(page), { timeout: 15_000 }).toBe(true);
  await page.getByRole("button", { name: /SIM31/i }).click();
  await expect(map).toHaveAttribute("data-trip-route", "SIM31");
  await expect.poll(() => routeIsClearOfCard(page), { timeout: 15_000 }).toBe(true);

  await page.setViewportSize({ width: 1280, height: 380 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(380);
});

test("mobile planner opens full, drops to half with the trip above the sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlan(page);
  const sheet = page.locator(".sheet");
  const map = page.locator(".network-map-host.maplibregl-map");
  await expect(sheet).toHaveAttribute("data-snap", "full");
  await expect(map).not.toHaveAttribute("data-trip-route", /.+/);
  await chooseCollege(page);
  await expect(map).toHaveAttribute("data-trip-route", "SIM33C");
  await expect(sheet).toHaveAttribute("data-snap", "half");
  await expect.poll(() => routeIsClearOfCard(page), { timeout: 15_000 }).toBe(true);
  // Choosing another option re-draws the trip without moving the sheet.
  await page.getByRole("button", { name: /SIM31/i }).click();
  await expect(map).toHaveAttribute("data-trip-route", "SIM31");
  await expect(sheet).toHaveAttribute("data-snap", "half");
  await expect.poll(() => routeIsClearOfCard(page), { timeout: 15_000 }).toBe(true);
  // Editing the destination clears the trip and brings the full sheet back.
  await page.getByLabel("To", { exact: true }).fill("Coll");
  await expect(map).not.toHaveAttribute("data-trip-route", /.+/);
  await expect(sheet).toHaveAttribute("data-snap", "full");
});
