import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { directionButton, openInApp, pickDirection } from "./helpers/filters";

const NOW = () => new Date().toISOString();

const stop = (stopId: string, name: string) => ({ stopId, name, lat: 40.6, lon: -74.1, dropOffOnly: false });

const TO_CITY = Array.from({ length: 24 }, (_, i) => stop(`10${i}`, `STOP ${i + 1} ST/${i + 1} AV`));
const TO_SI = Array.from({ length: 24 }, (_, i) => stop(`20${i}`, `RETURN ${i + 1} ST/${i + 1} AV`));

function bus(partial: Record<string, unknown>) {
  return {
    routeShortName: "SIM1",
    destinationName: "MIDTOWN",
    currentStopName: null,
    numberOfStopsAway: 0,
    distanceFromStopMeters: 100,
    proximityText: "approaching",
    trackingState: "live",
    observationAgeSeconds: 5,
    occupancy: null,
    ...partial,
  };
}

async function mockRoute(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
    localStorage.setItem("statentransit.commuteDirection", "to_city");
    sessionStorage.removeItem("statentransit.directionManualOverride");
  });
  await mockNetworkMapApi(page);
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
  await page.route("**/api/routes/SIM1/layout", (route) =>
    route.fulfill({
      json: {
        route: "SIM1",
        directions: [
          { directionId: 0, directionLabel: "To Manhattan", stops: TO_CITY },
          { directionId: 1, directionLabel: "To Staten Island", stops: TO_SI },
        ],
      },
    }),
  );
  await page.route("**/api/routes/SIM1/vehicles", (route) =>
    route.fulfill({
      json: {
        lineRef: "MTA NYCT_SIM1",
        responseTimestamp: NOW(),
        fetchedAt: NOW(),
        alerts: [],
        vehicles: [
          bus({
            vehicleRef: "MTA NYCT_1697",
            tripId: "MTA NYCT_run-1",
            directionId: 0,
            nextStopId: "103",
            minutesAway: 0,
            currentStopName: "STOP 4 ST/4 AV",
            occupancy: { summary: "seatsAvailable", passengerCount: 11, capacity: 65, loadFactor: "fewSeatsAvailable" },
          }),
          // A second report of the same journey must not inflate the header or timeline.
          bus({ vehicleRef: "replacement", tripId: "run-1", directionId: 0, nextStopId: "103" }),
          bus({
            vehicleRef: "MTA NYCT_1702",
            directionId: 0,
            nextStopId: "1018",
            minutesAway: 14,
            proximityText: "3 stops away",
            numberOfStopsAway: 3,
          }),
          bus({
            vehicleRef: "MTA NYCT_1560",
            directionId: 1,
            nextStopId: "205",
            minutesAway: 2,
            proximityText: "< 1 stop away",
            destinationName: "PT RCHMND",
          }),
        ],
      },
    }),
  );
}

test.describe("route timeline", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockRoute(page);
  });

  test("map-only buses wait for a stop and recover after a dropped request", async ({ page }) => {
    await page.route("**/api/vehicles", route => route.fulfill({ json: {
      fetchedAt: NOW(), feedStatus: "ok", routes: ["SIM1"],
      vehicles: [{ id: "MTA NYCT_1697", route: "SIM1", directionId: 0,
        lat: 40.6, lon: -74.1, nextStopId: null }],
    } }));
    let requests = 0;
    await page.route("**/api/routes/SIM1/vehicles", route => {
      requests++;
      return requests === 1 ? route.abort("failed") : route.fallback();
    });
    await page.goto("/route/SIM1?bus=MTA%20NYCT_1697");
    await expect(page.locator('[data-stop-id="103"] .route-bus--selected')).toContainText("1697");
    await expect(page.locator(".route-timeline__buses--loose")).toHaveCount(0);
    await expect(page.locator(".sheet-route-tools")).toContainText("3 live");
  });

  test("a map with no stop IDs never creates a loose list during a route outage", async ({ page }) => {
    await page.route("**/api/vehicles", route => route.fulfill({ json: {
      fetchedAt: NOW(), feedStatus: "ok", routes: ["SIM1"],
      vehicles: [{ id: "MTA NYCT_1697", route: "SIM1", directionId: 0,
        lat: 40.6, lon: -74.1, nextStopId: null }],
    } }));
    let recovered = false;
    await page.route("**/api/routes/SIM1/vehicles", route => recovered ? route.fallback() : route.fulfill({
      json: { vehicles: [], alerts: [], feedStatus: "operator_failed" },
    }));
    await page.goto("/route/SIM1?bus=MTA%20NYCT_1697");
    await expect(page.getByText(/Live stop updates unavailable/)).toBeVisible();
    await expect(page.locator(".route-timeline__buses--loose")).toHaveCount(0);
    await expect(page.locator(".sheet-route-tools")).not.toContainText("live");
    recovered = true;
    await page.getByRole("button", { name: "Refresh route" }).click();
    await expect(page.locator('[data-stop-id="103"] .route-bus--selected')).toContainText("1697");
  });

  test("an operator failure keeps the last stop but drops the live count and ETA", async ({ page }) => {
    await page.goto("/route/SIM1");
    const busRow = page.locator('[data-stop-id="103"] .route-bus');
    await expect(busRow).toContainText("<1 min");
    await page.route("**/api/routes/SIM1/vehicles", route => route.fulfill({
      json: { vehicles: [], alerts: [], feedStatus: "operator_failed" },
    }));
    await page.getByRole("button", { name: "Refresh route" }).click();
    await expect(busRow).toContainText("stale");
    await expect(busRow).not.toContainText("<1 min");
    await expect(page.locator(".sheet-route-tools")).not.toContainText("live");
    await expect(page.getByText("No buses on this route right now.")).toHaveCount(0);
  });

  test("buses sit under the stop they are approaching, with details", async ({ page }) => {
    await page.goto("/route/SIM1");
    const stops = page.getByRole("region", { name: "Stops" });
    const row = stops.locator(".route-timeline__stop", { hasText: "Stop 4 St" });
    const card = row.locator(".route-bus");
    await expect(card).toHaveCount(1);
    await expect(page.locator(".sheet-route-tools")).toContainText("3 live");
    await expect(card).toContainText("<1 min");
    await expect(card).toContainText("Approaching");
    await expect(card).toContainText("1697");
    await expect(card).toContainText("~11 passengers");
    await expect(card).toContainText("Some seats");

    // Default direction is the commute side (to Manhattan): the other bus is further down the list.
    await expect(stops.locator(".route-bus")).toHaveCount(2);
    await expect(stops.locator(".route-timeline__stop", { hasText: "Stop 19 St" })).toContainText(
      "3 stops away",
    );
    await expect(stops.locator(".route-timeline__stop", { hasText: "Return 6 St" })).toHaveCount(0);
  });

  test("direction toggle swaps the stop list and buses", async ({ page }) => {
    await page.goto("/route/SIM1");
    const group = page.getByRole("group", { name: "Route direction" });
    await expect(group.getByRole("button", { name: /To Manhattan/ })).toHaveAttribute("aria-pressed", "true");
    await group.getByRole("button", { name: /To Staten Island/ }).click();
    const stops = page.getByRole("region", { name: "Stops" });
    await expect(stops.locator(".route-timeline__stop", { hasText: "Return 6 St" })).toContainText("1560");
    await expect(stops.locator(".route-bus")).toHaveCount(1);
  });

  test("a selected bus opens its direction, scrolls into view and is highlighted", async ({ page }) => {
    await page.goto("/route/SIM1?bus=MTA%20NYCT_1560");
    const selected = page.locator(".route-bus--selected");
    await expect(selected).toHaveCount(1);
    await expect(selected).toContainText("1560");
    await expect(selected).toBeInViewport();
    const group = page.getByRole("group", { name: "Route direction" });
    await expect(group.getByRole("button", { name: /To Staten Island/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("the map's direction button and the page's switch stay together", async ({ page }) => {
    const button = directionButton(page);
    const group = page.getByRole("group", { name: "Route direction" });
    const lit = group.locator('[aria-pressed="true"]');

    // Opens on the picked filter, not the to-Manhattan commute side.
    await page.goto("/");
    await pickDirection(page, "To Staten Island");
    await openInApp(page, "/route/SIM1");
    await expect(lit).toContainText("To Staten Island");
    await expect(button).toHaveAccessibleName("Travel direction: To Staten Island");

    // Both directions on the map; the list stays where it was.
    await button.click();
    await expect(button).toHaveAccessibleName("Travel direction: Both");
    await expect(lit).toContainText("To Staten Island");
    await button.click();
    await expect(button).toHaveAccessibleName("Travel direction: To Manhattan");
    await expect(lit).toContainText("To Manhattan");
    await group.getByRole("button", { name: /To Staten Island/ }).click();
    await expect(button).toHaveAccessibleName("Travel direction: To Staten Island");

    // A bus going the other way brings the map with it; the picked filter is untouched.
    await page.locator(".route-direction__btn", { hasText: "To Manhattan" }).click();
    await page.locator(".route-bus__btn", { hasText: "1697" }).click();
    await expect(page).toHaveURL(/bus=MTA%20NYCT_1697$/);
    await expect(lit).toContainText("To Manhattan");
    await expect(button).toHaveAccessibleName("Travel direction: To Manhattan");
    await page.getByRole("button", { name: "Go home" }).click();
    await expect(button).toHaveAccessibleName("Travel direction: To Staten Island");
  });

  test("tapping a bus selects it (?bus=) and a stop opens the stop view", async ({ page }) => {
    await page.goto("/route/SIM1");
    await page.locator(".route-bus__btn", { hasText: "1697" }).click();
    await expect(page).toHaveURL(/\/route\/SIM1\?bus=MTA%20NYCT_1697$/);
    await expect(page.locator(".route-bus--selected")).toContainText("1697");
    await page.getByRole("link", { name: /Stop 4 St/ }).click();
    await expect(page).toHaveURL(/\/stop\/103$/);
  });

  test("a rider on the bus picks a stop and sees how far it is", async ({ page }) => {
    let stopsAway = 3;
    await page.route("**/api/stops/1010/monitoring?buses=all", (route) =>
      route.fulfill({
        json: {
          stopCode: "1010",
          responseTimestamp: NOW(),
          fetchedAt: NOW(),
          alerts: [],
          arrivals: [
            bus({
              vehicleRef: "MTA NYCT_1697",
              tripId: "MTA NYCT_run-1",
              numberOfStopsAway: stopsAway,
              minutesAway: stopsAway * 2,
              expectedArrivalTime: "2026-12-30T08:22:00-05:00",
            }),
          ],
        },
      }),
    );
    await page.goto("/route/SIM1");
    await expect(page.getByRole("button", { name: "I’m on this bus" })).toHaveCount(0);
    await page.locator(".route-bus__btn", { hasText: "1697" }).click();
    await page.getByRole("button", { name: "I’m on this bus" }).click();

    const card = page.getByRole("region", { name: "Your ride" });
    await expect(card).toBeInViewport();
    await expect(card).toContainText("You’re on bus 1697");
    const select = card.getByLabel("Where are you getting off?");
    await expect(select.locator("option", { hasText: "Stop 3 St" })).toHaveCount(0);
    await select.selectOption("1010");
    await expect(card).toContainText("3 stops before yours");
    await expect(card).toContainText("in about 6 min (8:22 AM)");
    if (process.env.RIDE_SHOTS) await page.screenshot({ path: `${process.env.RIDE_SHOTS}/ride.png` });

    // A reload keeps the ride, and the card says when the stop is next.
    stopsAway = 0;
    await page.reload();
    await expect(card).toContainText("Your stop is next");
    await expect(card).toBeInViewport();
    if (process.env.RIDE_SHOTS) await page.screenshot({ path: `${process.env.RIDE_SHOTS}/next.png` });

    await card.getByRole("button", { name: "End ride" }).click();
    await expect(card).toHaveCount(0);
    await expect(page).toHaveURL(/\/route\/SIM1\?bus=MTA%20NYCT_1697$/);
  });

  test("the stop list scrolls inside the half-height sheet on phones", async ({ page }) => {
    await page.goto("/route/SIM1");
    const sheet = page.locator(".sheet");
    await expect(sheet).toHaveAttribute("data-snap", "half");
    const content = page.locator(".sheet__content");
    await expect(content).toHaveClass(/sheet__content--scroll/);
    await expect(page.locator(".route-timeline__stop").first()).toBeVisible();
    await page.mouse.move(195, 700);
    await page.mouse.wheel(0, 600);
    await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    await expect(sheet).toHaveAttribute("data-snap", "half");
  });

  test("desktop sidebar shows the timeline", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/route/SIM1");
    await expect(page.locator(".route-bus")).toHaveCount(2);
  });
});

const SCHEDULE_NOW = new Date("2026-12-31T17:00:00.000Z");

const ROUTE_NET = {
  firstDate: "20261231",
  feeds: { "mta-nyct-sim": { through: "2027-01-02" } },
  stops: {
    "103": { name: "STOP 4 ST/4 AV", lat: 40.58, lon: -74.15, mode: "bus" },
    "104": { name: "A VERY LONG PICKUP STOP NAME ON VICTORY BOULEVARD", lat: 40.59, lon: -74.14, mode: "bus" },
    "200": { name: "DROP OFF AV", lat: 40.75, lon: -73.99, mode: "bus" },
    "205": { name: "RETURN 6 ST/6 AV", lat: 40.74, lon: -73.98, mode: "bus" },
  },
  routes: {
    SIM1: { mode: "bus", name: "SIM1", short: "SIM1", color: "#00933C", text: "#FFFFFF" },
  },
  services: ["11"],
  patterns: [
    {
      route: "SIM1",
      dir: "0",
      sign: "Midtown",
      stops: ["103", "104", "200"],
      profiles: [[0, 8, 40]],
      trips: [[0, 12 * 60 + 20, 0, "out-1220"]],
      noExit: [0],
      noBoard: [2],
    },
    {
      route: "SIM1",
      dir: "1",
      sign: "Staten Island",
      stops: ["205", "103"],
      profiles: [[0, 40]],
      trips: [[0, 12 * 60 + 30, 0, "back-1230"]],
      noExit: [0],
      noBoard: [1],
    },
  ],
};

async function mockRouteSchedule(page: Page, net: typeof ROUTE_NET) {
  const path = "/data/transit-net-w7fixture.json";
  await page.route("**/data/transit-net.json", (route) =>
    route.fulfill({
      json: { path, hash: "w7fixture", firstDate: net.firstDate, feeds: net.feeds },
    }),
  );
  await page.route(`**${path}`, (route) => route.fulfill({ json: net }));
}

async function mockTimedRoute(page: Page, net: typeof ROUTE_NET = ROUTE_NET) {
  await page.clock.install({ time: SCHEDULE_NOW });
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
    localStorage.setItem("statentransit.commuteDirection", "to_city");
    sessionStorage.removeItem("statentransit.directionManualOverride");
  });
  await mockNetworkMapApi(page);
  await mockRouteSchedule(page, net);
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  const emptyVehicles = {
    asOf: SCHEDULE_NOW.toISOString(),
    fetchedAt: SCHEDULE_NOW.toISOString(),
    source: "fixture",
    routes: [],
    vehicles: [],
    feedStatus: "ok",
  };
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: emptyVehicles }));
  await page.route("**/api/network/vehicles", (route) => route.fulfill({ json: emptyVehicles }));
  await page.route("**/api/routes/active*", (route) => route.fulfill({ json: { routes: [] } }));
  await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
  await page.route("**/api/gtfs/geo*", (route) =>
    route.fulfill({
      json: {
        stops: ROUTE_NET.stops,
        routeDirectionBoardStops: { SIM1: { "0": ["103", "104"], "1": ["205"] } },
        routeDirectionAlightStops: { SIM1: { "0": ["200"], "1": ["103"] } },
        routeDirectionStops: { SIM1: { "0": ["103", "104", "200"], "1": ["205", "103"] } },
      },
    }),
  );
  await page.route("**/api/routes/SIM1/layout", (route) =>
    route.fulfill({
      json: {
        route: "SIM1",
        directions: [
          {
            directionId: 0,
            directionLabel: "To Manhattan",
            stops: [
              { stopId: "103", name: "STOP 4 ST/4 AV", lat: 40.58, lon: -74.15 },
              {
                stopId: "104",
                name: "A VERY LONG PICKUP STOP NAME ON VICTORY BOULEVARD",
                lat: 40.59,
                lon: -74.14,
              },
              { stopId: "200", name: "DROP OFF AV", lat: 40.75, lon: -73.99 },
            ],
          },
          {
            directionId: 1,
            directionLabel: "To Staten Island",
            stops: [
              { stopId: "205", name: "RETURN 6 ST/6 AV", lat: 40.74, lon: -73.98 },
              { stopId: "103", name: "STOP 4 ST/4 AV", lat: 40.58, lon: -74.15 },
            ],
          },
        ],
      },
    }),
  );
  await page.route("**/api/routes/SIM1/vehicles", (route) =>
    route.fulfill({
      json: {
        lineRef: "MTA NYCT_SIM1",
        responseTimestamp: SCHEDULE_NOW.toISOString(),
        fetchedAt: SCHEDULE_NOW.toISOString(),
        alerts: [],
        vehicles: [
          bus({
            vehicleRef: "MTA NYCT_1697",
            tripId: "run-live",
            directionId: 0,
            nextStopId: "103",
            minutesAway: 2,
          }),
        ],
      },
    }),
  );
}

test.describe("route next times", () => {
  test("pickup stops show the next scheduled time, and a live bus hides it", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await mockTimedRoute(page);
    await page.goto("/route/SIM1");
    const stops = page.getByRole("region", { name: "Stops" });
    const liveStop = stops.locator(".route-timeline__stop", { hasText: "Stop 4 St" });
    await expect(liveStop.locator(".route-bus")).toHaveCount(1);
    await expect(liveStop.locator(".route-timeline__when")).toHaveCount(0);

    const laterStop = stops.locator(".route-timeline__stop", { hasText: "Very Long Pickup" });
    await expect(laterStop.locator(".route-timeline__when")).toHaveText("12:28 PM");
    await expect(laterStop.locator(".route-timeline__when")).toHaveClass(/route-timeline__when--scheduled/);
    const nameBox = await laterStop.locator(".route-timeline__name").boundingBox();
    const timeBox = await laterStop.locator(".route-timeline__when").boundingBox();
    expect(nameBox && timeBox && nameBox.x + nameBox.width <= timeBox.x + 1).toBeTruthy();
    expect(timeBox && timeBox.x + timeBox.width <= 320).toBeTruthy();

    await expect(stops.locator(".route-timeline__stop", { hasText: "Drop Off" }).locator(".route-timeline__when")).toHaveCount(0);

    await page.getByRole("group", { name: "Route direction" }).getByRole("button", { name: /To Staten Island/ }).click();
    await expect(stops.locator(".route-timeline__stop", { hasText: "Return 6 St" }).locator(".route-timeline__when")).toHaveText(
      "12:30 PM",
    );
  });

  test("no service in the next 3 hours is one line", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const quiet = {
      ...ROUTE_NET,
      patterns: ROUTE_NET.patterns.map((pattern) => ({ ...pattern, trips: [] })),
    };
    await mockTimedRoute(page, quiet);
    await page.route("**/api/routes/SIM1/vehicles", (route) =>
      route.fulfill({
        json: {
          lineRef: "MTA NYCT_SIM1",
          responseTimestamp: SCHEDULE_NOW.toISOString(),
          fetchedAt: SCHEDULE_NOW.toISOString(),
          alerts: [],
          vehicles: [],
        },
      }),
    );
    await page.goto("/route/SIM1");
    await expect(page.getByText("No buses in the next 3 hours.")).toHaveCount(1);
    await expect(page.locator(".route-timeline__when")).toHaveCount(0);
  });
});
