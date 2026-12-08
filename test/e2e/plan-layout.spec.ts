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

/** The fitted trip sits inside the map with `pad` px to spare on every side. */
async function routeFitsWithin(page: Page, pad: number) {
  return page.evaluate((margin) => {
    const host = document.querySelector<HTMLElement>(".plan-map-host");
    const box = host?.dataset.tripBox?.split(",").map(Number);
    if (!host || !box || box.length !== 4) return false;
    const [x0, y0, x1, y1] = box;
    return (
      x0 >= margin - 2 && y0 >= margin - 2 &&
      x1 <= host.clientWidth - margin + 2 && y1 <= host.clientHeight - margin + 2
    );
  }, pad);
}

async function chooseCollege(page: Page) {
  await page.getByLabel("To", { exact: true }).fill("College");
  await page.getByRole("option", { name: /college of staten island/i }).click();
}

test("desktop planner lives in the sidebar and fits each selected route", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPlan(page);
  const panel = page.locator(".plan-panel");
  const map = page.locator(".plan-map-host.maplibregl-map");
  await expect(map.locator("canvas.maplibregl-canvas")).toBeVisible();
  await expect(map).toHaveAttribute("data-basemap", /.+/);
  await expect(map).not.toHaveAttribute("data-trip-route", /.+/);
  // The planner is the 400px sidebar now; its (temporary) trip map stacks under the results.
  const sheetBox = (await page.locator(".sheet").boundingBox())!;
  const panelBox = (await panel.boundingBox())!;
  const mapBox = (await map.boundingBox())!;
  expect(Math.abs(sheetBox.width - 400)).toBeLessThanOrEqual(1);
  expect(panelBox.width).toBeLessThanOrEqual(sheetBox.width);
  expect(mapBox.height).toBe(280);
  expect(mapBox.width).toBeLessThanOrEqual(sheetBox.width);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(800);

  await chooseCollege(page);
  await expect(map).toHaveAttribute("data-trip-route", "SIM33C");
  await expect(map.locator(".bus-marker")).toBeVisible();
  await expect.poll(() => routeFitsWithin(page, 48)).toBe(true);
  await page.locator(".plan-result").filter({ hasText: "SIM31" }).getByRole("button").click();
  await expect(map).toHaveAttribute("data-trip-route", "SIM31");
  await expect.poll(() => routeFitsWithin(page, 48)).toBe(true);

  await page.setViewportSize({ width: 1280, height: 380 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(380);
});

test("mobile planner puts a 280px map below the results", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlan(page);
  const map = page.locator(".plan-map-host.maplibregl-map");
  await expect(map).toHaveCount(0);
  await chooseCollege(page);
  await expect(map).toHaveAttribute("data-trip-route", "SIM33C");
  const mapBox = (await map.boundingBox())!;
  const panelBox = (await page.locator(".plan-panel").boundingBox())!;
  expect(mapBox.height).toBe(280);
  expect(mapBox.y).toBeGreaterThanOrEqual(panelBox.y + panelBox.height);
});
