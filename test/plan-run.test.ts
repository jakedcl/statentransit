import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bindDepartures, buildNet, plan, type RawNet } from "../shared/planner/index.ts";
import { simbusPlannerConfig } from "../config/planner.ts";
import { plannerRegionOf } from "../config/planner-regions.ts";
import { dayStart } from "../shared/planner/time.ts";
import { resetPlanNetForTests } from "../client/lib/plan-net.ts";
import {
  PLAN_LIVE_AHEAD_MS,
  netForDate,
  runPlan,
  shouldPollPlan,
} from "../client/lib/plan-run.ts";
import type { StopMonitoringPayload } from "../client/lib/types.ts";

const fixture = JSON.parse(readFileSync("test/fixtures/planner-net.json", "utf8")) as RawNet;
const pointer = {
  path: "/data/transit-net-fixture.json",
  hash: "fixture",
  firstDate: fixture.firstDate,
  feeds: fixture.feeds,
};

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockScheduleFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("transit-net.json")) return jsonResponse(pointer);
      if (url.includes("transit-net-fixture.json")) return jsonResponse(fixture);
      throw new Error(`unexpected fetch ${url}`);
    }),
  );
}

afterEach(() => {
  resetPlanNetForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("planner config and named trips", () => {
  it("plans Eltingville to Midtown at 7 AM as a direct SIM trip", () => {
    const net = buildNet(fixture, simbusPlannerConfig.regionOf);
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 7 * 60 * 60_000;
    const result = plan(
      net,
      bindDepartures(net, null, simbusPlannerConfig.timeZone),
      simbusPlannerConfig,
      net.stops.get("202097")!,
      net.stops.get("401851")!,
      at,
    );
    expect(result.trips.length).toBeGreaterThan(0);
    expect(result.trips[0]?.legs).toHaveLength(1);
    expect(result.trips[0]?.legs[0]?.departure.route.short).toBe("SIM4");
  });

  it("returns nothing from Tottenville to Eltingville", () => {
    const net = buildNet(fixture, simbusPlannerConfig.regionOf);
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 7 * 60 * 60_000;
    const result = plan(
      net,
      bindDepartures(net, null, simbusPlannerConfig.timeZone),
      simbusPlannerConfig,
      net.stops.get("203833")!,
      net.stops.get("202097")!,
      at,
    );
    expect(result.trips).toEqual([]);
  });

  it("gives every committed stop the expected region", () => {
    const joined = JSON.parse(
      readFileSync("client/public/data/transit-net-44488ff35274.json", "utf8"),
    ) as RawNet;
    const net = buildNet(joined, plannerRegionOf);
    for (const stop of net.stops.values()) {
      expect(stop.region).toBe(plannerRegionOf(stop));
    }
    expect(plannerRegionOf({ lat: 40.560594, lon: -74.171242 })).toBe("si");
    expect(plannerRegionOf({ lat: 40.752415, lon: -73.97947 })).toBe("manhattan");
    expect(plannerRegionOf({ lat: 40.6892, lon: -74.0165 })).toBe("governors-island");
    expect(plannerRegionOf({ lat: 40.7614, lon: -73.9508 })).toBe("roosevelt-island");
    expect(plannerRegionOf({ lat: 40.8176, lon: -73.888 })).toBe("bronx");
    expect(plannerRegionOf({ lat: 40.7484, lon: -73.9857 })).toBe("manhattan");
  });

  it("plans Eltingville to Midtown on the real schedule", () => {
    const joined = JSON.parse(
      readFileSync("client/public/data/transit-net-44488ff35274.json", "utf8"),
    ) as RawNet;
    const net = buildNet(joined, plannerRegionOf);
    const from = net.stops.get("202097")!;
    const to = net.stops.get("450040")!;
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 7 * 60 * 60_000;
    const result = plan(
      net,
      bindDepartures(net, null, simbusPlannerConfig.timeZone),
      simbusPlannerConfig,
      from,
      to,
      at,
    );
    expect(result.trips.length).toBeGreaterThan(0);
    expect(result.trips.every((trip) => trip.legs.length === 1)).toBe(true);
    expect(result.trips[0]?.legs[0]?.departure.route.mode).toBe("bus");
  });

  it("offers the SI Ferry from St. George to Wall St", () => {
    const joined = JSON.parse(
      readFileSync("client/public/data/transit-net-44488ff35274.json", "utf8"),
    ) as RawNet;
    const net = buildNet(joined, plannerRegionOf);
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 8 * 60 * 60_000;
    const result = plan(
      net,
      bindDepartures(net, null, simbusPlannerConfig.timeZone),
      simbusPlannerConfig,
      { lat: 40.644169, lon: -74.072201 },
      { lat: 40.703161, lon: -74.006144 },
      at,
    );
    expect(result.trips.some((trip) => trip.legs.some((leg) => leg.departure.route.short === "SIF"))).toBe(
      true,
    );
  });

  it("changes from SIM to the East River ferry from New Springville to Williamsburg", () => {
    const joined = JSON.parse(
      readFileSync("client/public/data/transit-net-44488ff35274.json", "utf8"),
    ) as RawNet;
    const net = buildNet(joined, plannerRegionOf);
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 7 * 60 * 60_000;
    const result = plan(
      net,
      bindDepartures(net, null, simbusPlannerConfig.timeZone),
      simbusPlannerConfig,
      { lat: 40.587, lon: -74.161 },
      { lat: 40.708743, lon: -73.970224 },
      at,
    );
    expect(result.trips.length).toBeGreaterThan(0);
    expect(result.trips[0]?.legs.map((leg) => leg.departure.route.short)).toEqual(["SIM4", "ER"]);
  });

  it("plans Flatiron to 33 Sawyer Ave as SIM3 or SIM3C", () => {
    const joined = JSON.parse(
      readFileSync("client/public/data/transit-net-44488ff35274.json", "utf8"),
    ) as RawNet;
    const net = buildNet(joined, plannerRegionOf);
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 12 * 60 * 60_000;
    const result = plan(
      net,
      bindDepartures(net, null, simbusPlannerConfig.timeZone),
      simbusPlannerConfig,
      { lat: 40.7396, lon: -73.9897 },
      { lat: 40.617394, lon: -74.126424 },
      at,
    );
    expect(result.trips.length).toBeGreaterThan(0);
    expect(
      result.trips.some((trip) =>
        trip.legs.some((leg) => leg.departure.route.short === "SIM3" || leg.departure.route.short === "SIM3C"),
      ),
    ).toBe(true);
  });

  it("returns nothing from Tottenville to Eltingville on the real schedule", () => {
    const joined = JSON.parse(
      readFileSync("client/public/data/transit-net-44488ff35274.json", "utf8"),
    ) as RawNet;
    const net = buildNet(joined, plannerRegionOf);
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 7 * 60 * 60_000;
    const result = plan(
      net,
      bindDepartures(net, null, simbusPlannerConfig.timeZone),
      simbusPlannerConfig,
      net.stops.get("250045")!,
      net.stops.get("202097")!,
      at,
    );
    expect(result.trips).toEqual([]);
  });
});

describe("plan runner", () => {
  it("returns the scheduled plan when live data fails", async () => {
    mockScheduleFetch();
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 7 * 60 * 60_000;
    const result = await runPlan({
      from: { lat: 40.560594, lon: -74.171242 },
      to: { lat: 40.757575, lon: -73.990464 },
      at,
      now: at - 60_000,
      fetchLive: async (ids) => Object.fromEntries(ids.map((id) => [id, null])),
    });
    expect(result.live).toBe(false);
    expect(result.plan.trips.length).toBeGreaterThan(0);
    expect(result.plan.trips[0]?.legs[0]?.departure.live).toBe(false);
  });

  it("ignores live data when leaving more than 10 minutes from now", async () => {
    mockScheduleFetch();
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 7 * 60 * 60_000;
    const fetchLive = vi.fn(async () => ({}));
    const result = await runPlan({
      from: { lat: 40.560594, lon: -74.171242 },
      to: { lat: 40.757575, lon: -73.990464 },
      at,
      now: at - PLAN_LIVE_AHEAD_MS - 1,
      fetchLive,
    });
    expect(fetchLive).not.toHaveBeenCalled();
    expect(result.live).toBe(false);
    expect(result.plan.trips.length).toBeGreaterThan(0);
  });

  it("replans with live times and honors canceledTripIds", async () => {
    mockScheduleFetch();
    const at = dayStart("20270105", simbusPlannerConfig.timeZone) + 7 * 60 * 60_000;
    const liveAt = new Date(at + 5 * 60_000).toISOString();
    const result = await runPlan({
      from: { lat: 40.560594, lon: -74.171242 },
      to: { lat: 40.757575, lon: -73.990464 },
      at,
      now: at - 60_000,
      fetchLive: async (ids) => {
        const stops: Record<string, StopMonitoringPayload | null> = {};
        for (const id of ids) {
          stops[id] = {
            stopCode: id,
            responseTimestamp: liveAt,
            fetchedAt: liveAt,
            arrivals: [
              {
                lineRef: "SIM4",
                routeShortName: "SIM4",
                directionId: 0,
                destinationName: "Midtown",
                expectedArrivalTime: liveAt,
                aimedArrivalTime: liveAt,
                minutesAway: 5,
                distanceFromStopMeters: 100,
                numberOfStopsAway: 1,
                proximityText: null,
                occupancy: null,
                trackingState: "live",
                vehicleRecordedAtTime: liveAt,
                vehicleRef: "MTA NYCT_77",
                tripId: "MTA NYCT_SIM4-0700",
                schedulePunctuality: "late",
                scheduleDeltaMinutes: 5,
                observationAgeSeconds: 4,
              },
            ],
            alerts: [],
            canceledTripIds: [],
          };
        }
        return stops;
      },
    });
    expect(result.live).toBe(true);
    expect(result.plan.trips[0]?.legs[0]?.departure.live).toBe(true);

    resetPlanNetForTests();
    mockScheduleFetch();
    const canceled = await runPlan({
      from: { lat: 40.560594, lon: -74.171242 },
      to: { lat: 40.757575, lon: -73.990464 },
      at,
      now: at - 60_000,
      fetchLive: async (ids) => {
        const stops: Record<string, StopMonitoringPayload | null> = {};
        for (const id of ids) {
          stops[id] = {
            stopCode: id,
            responseTimestamp: liveAt,
            fetchedAt: liveAt,
            arrivals: [],
            alerts: [],
            canceledTripIds: ["SIM4-0700"],
          };
        }
        return stops;
      },
    });
    expect(canceled.plan.trips[0]?.legs[0]?.departure.at).not.toBe(at);
  });

  it("pauses polling when hidden or planning ahead", () => {
    const now = 1_000_000;
    expect(shouldPollPlan(now, now, false)).toBe(true);
    expect(shouldPollPlan(now, now, true)).toBe(false);
    expect(shouldPollPlan(now + PLAN_LIVE_AHEAD_MS + 1, now, false)).toBe(false);
  });

  it("drops an agency after its schedule end date", () => {
    const net = buildNet(fixture, simbusPlannerConfig.regionOf);
    const after = dayStart("20270108", simbusPlannerConfig.timeZone);
    const filtered = netForDate(net, after);
    expect(filtered.unavailable).toBe(true);
    expect(filtered.net.patterns).toEqual([]);
  });
});
