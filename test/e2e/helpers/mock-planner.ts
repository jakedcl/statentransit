import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { mockNetworkMapApi } from "./mock-network-map-api";

const BASE = JSON.parse(readFileSync("test/fixtures/planner-net.json", "utf8")) as {
  routes: Record<string, unknown>;
  patterns: unknown[];
};
BASE.routes.SIM1 = {
  mode: "bus",
  name: "Eltingville - Midtown",
  short: "SIM1",
  color: "#00933C",
  text: "#FFFFFF",
};
BASE.patterns.splice(1, 0, {
  route: "SIM1",
  dir: "0",
  sign: "Midtown",
  stops: ["202097", "401851"],
  profiles: [[0, 70]],
  trips: [
    [0, 430, 0, "SIM1-0710"],
    [0, 450, 0, "SIM1-0730"],
  ],
  noExit: [0],
  noBoard: [1],
});
const FIXTURE = JSON.stringify(BASE);

function withNearbyFerry(fixture: string, enabled: boolean | undefined): string {
  if (!enabled) return fixture;
  const net = JSON.parse(fixture) as {
    stops: Record<string, { name: string; lat: number; lon: number; mode: string }>;
  };
  net.stops["nycf:137"] = {
    name: "St. George",
    lat: ELTINGVILLE.lat + 0.001,
    lon: ELTINGVILLE.lon,
    mode: "ferry",
  };
  return JSON.stringify(net);
}

function eveningFixture(): string {
  const net = JSON.parse(FIXTURE) as {
    patterns: { route: string; trips: unknown[] }[];
  };
  const sim4 = net.patterns.find((pattern) => pattern.route === "SIM4");
  // 5:15 PM, so a 5:00 PM leave still has time to walk to the stop.
  sim4?.trips.push([0, 17 * 60 + 15, 0, "SIM4-1715"]);
  return JSON.stringify(net);
}
const HASH = createHash("sha256").update(FIXTURE).digest("hex").slice(0, 12);
const PATH = `/data/transit-net-${HASH}.json`;

export const PLANNER_FIXTURE_POINTER = {
  path: PATH,
  hash: HASH,
  firstDate: "20270105",
  feeds: { "mta-nyct-sim": { through: "2027-01-06" } },
};

/** Tuesday 5 Jan 2027, 6:55 AM America/New_York. SIM4 leaves Eltingville at 7:00. */
export const PLANNER_CLOCK = new Date("2027-01-05T11:55:00.000Z");

export const ELTINGVILLE = {
  label: "Eltingville Transit Center",
  lat: 40.560594,
  lon: -74.171242,
};
export const MIDTOWN = {
  label: "W 42 St / 8 Av",
  lat: 40.757575,
  lon: -73.990464,
};
export const TOTTENVILLE = {
  label: "Tottenville",
  lat: 40.502981,
  lon: -74.25147,
};

/** Serve the small planner fixture and optional monitoring payloads. */
export async function mockPlanner(
  page: Page,
  opts?: {
    monitoring?: Record<string, unknown>;
    monitoringStatus?: number;
    scheduleStatus?: number;
    delayScheduleMs?: number;
    /** Adds a 5:00 PM SIM4 so a future-time plan still has a trip. */
    eveningTrip?: boolean;
    /** Puts a NYC Ferry landing next to Eltingville so the planner asks for live boats. */
    ferryNearby?: boolean;
  },
): Promise<void> {
  await page.route("**/data/transit-net.json", async (route) => {
    if (opts?.delayScheduleMs) {
      await new Promise((resolve) => setTimeout(resolve, opts.delayScheduleMs));
    }
    if (opts?.scheduleStatus && opts.scheduleStatus >= 400) {
      return route.fulfill({ status: opts.scheduleStatus, json: { error: "down" } });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(PLANNER_FIXTURE_POINTER),
    });
  });
  const fixture = withNearbyFerry(opts?.eveningTrip ? eveningFixture() : FIXTURE, opts?.ferryNearby);
  await page.route(`**/data/transit-net-${HASH}.json`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: fixture,
    }),
  );
  await page.route("**/api/live/ferry", (route) =>
    route.fulfill({
      json: { at: PLANNER_CLOCK.getTime(), feedAt: PLANNER_CLOCK.getTime(), trips: [] },
    }),
  );
  await page.route("**/api/stops/monitoring?*", (route) => {
    if (opts?.monitoringStatus && opts.monitoringStatus >= 400) {
      return route.fulfill({ status: opts.monitoringStatus, json: { error: "down" } });
    }
    if (opts?.monitoring) return route.fulfill({ json: opts.monitoring });
    const ids =
      new URL(route.request().url()).searchParams.get("ids")?.split(",").filter(Boolean) ?? [];
    const fetchedAt = PLANNER_CLOCK.toISOString();
    return route.fulfill({
      json: Object.fromEntries(
        ids.map((id) => [
          id,
          {
            stopCode: id,
            responseTimestamp: fetchedAt,
            fetchedAt,
            arrivals: [],
            alerts: [],
            canceledTripIds: [],
          },
        ]),
      ),
    });
  });
}

export async function mockPlannerTrip(
  page: Page,
  opts?: {
    from?: { label: string; lat: number; lon: number };
    to?: { label: string; lat: number; lon: number };
    monitoring?: Record<string, unknown>;
    vehicles?: unknown[];
    delayScheduleMs?: number;
    scheduleStatus?: number;
    eveningTrip?: boolean;
    ferryNearby?: boolean;
  },
): Promise<void> {
  const from = opts?.from ?? ELTINGVILLE;
  const to = opts?.to ?? MIDTOWN;
  await mockNetworkMapApi(page);
  await mockPlanner(page, {
    monitoring: opts?.monitoring,
    delayScheduleMs: opts?.delayScheduleMs,
    scheduleStatus: opts?.scheduleStatus,
    eveningTrip: opts?.eveningTrip,
    ferryNearby: opts?.ferryNearby,
  });
  await page.clock.setFixedTime(PLANNER_CLOCK);
  await page.context().setGeolocation({ latitude: from.lat, longitude: from.lon });
  await page.context().grantPermissions(["geolocation"]);
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: from.label, results: [] } }),
  );
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({ json: { results: [to] } }),
  );
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({ json: { vehicles: opts?.vehicles ?? [] } }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: PLANNER_CLOCK.toISOString(),
        fetchedAt: PLANNER_CLOCK.toISOString(),
        source: "fixture",
        vehicles: [],
        routes: [],
      },
    }),
  );
}

export async function openPlannerTrip(page: Page, toQuery = "Midtown"): Promise<void> {
  await page.goto("/plan");
  await page.getByLabel("From", { exact: true }).waitFor();
  await page.getByLabel("To", { exact: true }).fill(toQuery);
  await page.getByRole("option").first().click();
  await page.locator("article.plan-result, .state-block").first().waitFor();
}

export function liveMonitoring(opts: {
  stopId?: string;
  tripId?: string;
  route?: string;
  expectedArrivalTime: string;
  canceledTripIds?: string[];
}): Record<string, unknown> {
  const stopId = opts.stopId ?? "202097";
  return {
    [stopId]: {
      stopCode: stopId,
      responseTimestamp: opts.expectedArrivalTime,
      fetchedAt: opts.expectedArrivalTime,
      arrivals: opts.canceledTripIds?.length
        ? []
        : [
            {
              lineRef: opts.route ?? "SIM4",
              routeShortName: opts.route ?? "SIM4",
              directionId: 0,
              destinationName: "Midtown",
              expectedArrivalTime: opts.expectedArrivalTime,
              aimedArrivalTime: opts.expectedArrivalTime,
              minutesAway: 5,
              distanceFromStopMeters: 100,
              numberOfStopsAway: 1,
              proximityText: null,
              occupancy: null,
              trackingState: "live",
              vehicleRecordedAtTime: opts.expectedArrivalTime,
              vehicleRef: "MTA NYCT_77",
              tripId: opts.tripId ?? "MTA NYCT_SIM4-0700",
              schedulePunctuality: "on_time",
              scheduleDeltaMinutes: 0,
              observationAgeSeconds: 4,
            },
          ],
      alerts: [],
      canceledTripIds: opts.canceledTripIds ?? [],
    },
  };
}
