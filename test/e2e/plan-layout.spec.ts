import { expect, test, type Page } from "@playwright/test";
import type { TripPlanOption } from "../../client/lib/types";

const flatiron = { latitude: 40.741, longitude: -73.9897 };
const college = { label: "College of Staten Island", lat: 40.608772, lon: -74.153263 };
const trip: TripPlanOption = {
  routeShortName: "SIM33C", directionId: 0, patternId: "test",
  boardStopId: "1", boardStopName: "E 23 ST/BROADWAY",
  alightStopId: "2", alightStopName: "VICTORY BLVD/WILLOWBROOK PARK",
  boardLat: flatiron.latitude, boardLon: flatiron.longitude,
  alightLat: college.lat, alightLon: college.lon,
  walkToMinutes: 4, rideMinutesEstimate: 51, walkFromMinutes: 9,
  waitMinutes: 4, totalMinutesEstimate: 68, nextArrivals: [], pathStopIds: [],
  pathCoords: [
    { lat: flatiron.latitude, lon: flatiron.longitude, name: "Board" },
    { lat: 40.677, lon: -74.003, name: "Via" },
    { lat: college.lat, lon: college.lon, name: "Alight" },
  ],
};

async function openPlan(page: Page) {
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
    vehicles: [{ trackingState: "live", lat: 40.681, lon: -74.004 }],
  } }));
  await page.goto("/plan");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("Flatiron");
}

async function chooseCollege(page: Page) {
  await page.getByLabel("To", { exact: true }).fill("College");
  await page.getByRole("option", { name: /college of staten island/i }).click();
}

test("desktop planner fills the viewport and fits each selected route", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPlan(page);
  const panel = page.locator(".plan-panel");
  const map = page.locator(".plan-map-host.leaflet-container");
  const line = map.locator(".plan-route-line");
  await expect(map.locator(".leaflet-tile").first()).toBeAttached();
  await expect(line).toHaveCount(0);
  const panelBox = (await panel.boundingBox())!;
  const mapBox = (await map.boundingBox())!;
  expect(Math.abs(panelBox.width - 400)).toBeLessThanOrEqual(1);
  expect(mapBox.width).toBeGreaterThan(700);
  expect(mapBox.x).toBe(panelBox.x + panelBox.width);
  expect(mapBox.y).toBe(64);
  expect(mapBox.y + mapBox.height).toBe(800);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(800);

  await chooseCollege(page);
  await expect(line).toHaveAttribute("stroke-width", "6");
  await expect(map.locator(".plan-start-dot, .plan-board-dot, .plan-alight-dot")).toHaveCount(3);
  await expect(map.locator(".plan-live-bus-dot")).toBeVisible();
  const route = (await line.boundingBox())!;
  expect(route.x).toBeGreaterThanOrEqual(mapBox.x + 44);
  expect(route.y).toBeGreaterThanOrEqual(mapBox.y + 44);
  expect(route.x + route.width).toBeLessThanOrEqual(mapBox.x + mapBox.width - 44);
  expect(route.y + route.height).toBeLessThanOrEqual(mapBox.y + mapBox.height - 44);
  const path = await line.getAttribute("d");
  await page.locator(".plan-result").filter({ hasText: "SIM31" }).getByRole("button").click();
  await expect(line).not.toHaveAttribute("d", path!);
  await expect(line).toHaveCount(1);

  await page.setViewportSize({ width: 1280, height: 380 });
  expect(await panel.evaluate((element) => element.scrollHeight)).toBeGreaterThan(316);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(380);
});

test("mobile planner puts a 280px map below the results", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlan(page);
  const map = page.locator(".plan-map-host.leaflet-container");
  await expect(map).toHaveCount(0);
  await chooseCollege(page);
  await expect(map.locator(".plan-route-line")).toBeVisible();
  const mapBox = (await map.boundingBox())!;
  const panelBox = (await page.locator(".plan-panel").boundingBox())!;
  expect(mapBox.height).toBe(280);
  expect(mapBox.y).toBeGreaterThanOrEqual(panelBox.y + panelBox.height);
});
