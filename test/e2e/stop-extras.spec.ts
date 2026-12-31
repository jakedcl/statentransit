import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const RAMP = { id: "805016", lat: 40.643734, lon: -74.073046 };
const MID = { id: "200535", lat: 40.612738, lon: -74.12654 };

async function mockBusStop(page: import("@playwright/test").Page, stop: typeof RAMP, name: string) {
  await mockNetworkMapApi(page);
  await page.route(`**/api/stops/${stop.id}`, (route) =>
    route.fulfill({
      json: { id: stop.id, code: stop.id, name, lat: stop.lat, lon: stop.lon, direction: null, routes: [] },
    }),
  );
  await page.route(`**/api/stops/${stop.id}/monitoring`, (route) =>
    route.fulfill({
      json: {
        stopCode: stop.id,
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        arrivals: [],
        alerts: [],
      },
    }),
  );
}

test("a bus stop near St. George links walking directions and the ferry", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await mockBusStop(page, RAMP, "SAINT GEORGE FERRY/RAMP D");
  await page.goto(`/stop/${RAMP.id}`);
  const walk = page.getByRole("link", { name: "Walking directions in Google Maps" });
  await expect(walk).toBeVisible();
  await expect(walk).toHaveAttribute(
    "href",
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${RAMP.lat},${RAMP.lon}`)}&travelmode=walking`,
  );
  const nearby = page.getByRole("region", { name: "Also nearby" });
  await expect(nearby).toBeVisible();
  await expect(nearby.getByRole("link", { name: /St\. George Ferry Terminal/ })).toBeVisible();
  const extras = page.locator(".stop-extras");
  expect(await extras.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await nearby.getByRole("link", { name: /St\. George Ferry Terminal/ }).click();
  await expect(page).toHaveURL(/\/stop\/sif(?::|%3A)stgeorge/);
  await expect(page.getByRole("heading", { name: "St. George Ferry Terminal" })).toBeVisible();
});

test("a mid-island stop has directions and no empty nearby section", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await mockBusStop(page, MID, "VICTORY BLVD/MOUNTAINVIEW AV");
  await page.goto(`/stop/${MID.id}`);
  await expect(page.getByRole("link", { name: "Walking directions in Google Maps" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Also nearby" })).toHaveCount(0);
});

test("a ferry page lists nearby bus stops and fits at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await mockNetworkMapApi(page);
  await page.route("**/api/stops/*", (route) => {
    const id = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    if (!/^\d+$/.test(id)) return route.fallback();
    return route.fulfill({
      json: {
        id,
        code: id,
        name: `Stop ${id}`,
        lat: 40.643734,
        lon: -74.073046,
        direction: null,
        routes: [],
      },
    });
  });
  await page.route("**/api/stops/*/monitoring", (route) =>
    route.fulfill({
      json: {
        stopCode: "0",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        arrivals: [],
        alerts: [],
      },
    }),
  );
  await page.goto("/stop/sif:stgeorge");
  const walk = page.getByRole("link", { name: "Walking directions in Google Maps" });
  await expect(walk).toBeVisible();
  await expect(walk).toHaveAttribute("href", /travelmode=walking/);
  const nearby = page.getByRole("region", { name: "Also nearby" });
  await expect(nearby).toBeVisible();
  await expect(nearby.getByRole("link")).toHaveCount(3);
  const extras = page.locator(".stop-extras");
  expect(await extras.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await nearby.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/stop\/\d+/);
  await expect(page.locator(".stop-view")).toBeVisible();
});
