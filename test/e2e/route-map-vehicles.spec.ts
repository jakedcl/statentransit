import { expect, test } from "@playwright/test";
import { mockNetworkMapApi, routeDirectionShape } from "./helpers/mock-network-map-api";

test("route page paints map buses from /api/routes/:id/vehicles before network bundle", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);

  const mid = routeDirectionShape("SIM30", 0);
  const [lat, lon] = mid[Math.floor(mid.length / 2)]!;
  const vehicle = {
    vehicleRef: "route-page-bus",
    tripId: "t1",
    lineRef: "MTA NYCT_SIM30",
    routeShortName: "SIM30",
    directionId: 0,
    destinationName: "Midtown",
    lat,
    lon,
    bearing: 90,
    trackingState: "live",
    nextStopId: null,
  };

  let networkCalls = 0;
  await page.route("**/api/vehicles", async (route) => {
    networkCalls++;
    await new Promise((r) => setTimeout(r, 20_000));
    await route.fulfill({ json: { vehicles: [], feedStatus: "ok" } });
  });

  await page.route("**/api/routes/SIM30/vehicles", async (route) => {
    await route.fulfill({
      json: {
        lineRef: "MTA NYCT_SIM30",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        vehicles: [
          vehicle,
          { ...vehicle, vehicleRef: "north", tripId: "t2", lat: 40.765365, lon: -73.979669 },
          { ...vehicle, vehicleRef: "south", tripId: "t3", lat: 40.627732, lon: -74.170197 },
        ],
        alerts: [],
      },
    });
  });

  await page.goto("/route/SIM30");
  await page.waitForFunction(
    () => document.querySelectorAll(".bus-marker-root").length >= 1,
    null,
    { timeout: 12_000 },
  );
  await expect.poll(() => page.evaluate(() => {
    const sheet = document.querySelector(".sheet")!.getBoundingClientRect();
    const controls = document.querySelector("[data-map-controls]")!.getBoundingClientRect();
    const bar = document.querySelector("#map-filter-bar")!.getBoundingClientRect();
    return [...document.querySelectorAll(".bus-marker-root")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth &&
        r.bottom <= Math.min(sheet.top, bar.top) &&
        (r.right <= controls.left || r.top >= controls.bottom);
    }).length;
  })).toBe(3);
  expect(networkCalls).toBeLessThanOrEqual(1);
});