import { describe, expect, it } from "vitest";
import {
  MAX_ARRIVALS_PER_ROUTE,
  scopedStopArrivals,
} from "../client/lib/stop-card-arrivals";
import type { StopMonitoringPayload } from "../client/lib/types";

function simArrival(
  routeShortName: string,
  minutesAway: number,
  vehicleRef: string,
) {
  return {
    routeShortName,
    destinationName: "MIDTOWN",
    minutesAway,
    vehicleRef,
    trackingState: "live" as const,
  };
}

function sim3cArrival(minutesAway: number, vehicleRef: string) {
  return simArrival("SIM3C", minutesAway, vehicleRef);
}

describe("scopedStopArrivals", () => {
  it(`returns at most ${MAX_ARRIVALS_PER_ROUTE} upcoming visits per route`, () => {
    const data: StopMonitoringPayload = {
      responseTimestamp: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      arrivals: [3, 8, 14, 21, 29].map((m, i) => sim3cArrival(m, `v${i}`)),
      alerts: [],
    };
    const rows = scopedStopArrivals(data);
    expect(rows).toHaveLength(MAX_ARRIVALS_PER_ROUTE);
    expect(rows.every((r) => r.routeShortName === "SIM3C")).toBe(true);
    expect(rows.map((r) => r.minutesAway)).toEqual([3, 8, 14]);
  });

  it("caps each route independently at one stop", () => {
    const data: StopMonitoringPayload = {
      responseTimestamp: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      arrivals: [
        ...[4, 9, 14, 19, 24].map((m, i) => simArrival("SIM1C", m, `1c-${i}`)),
        ...[5, 10, 15, 20, 25].map((m, i) => simArrival("SIM33C", m, `33c-${i}`)),
      ],
      alerts: [],
    };
    const rows = scopedStopArrivals(data);
    expect(rows.filter((r) => r.routeShortName === "SIM1C")).toHaveLength(
      MAX_ARRIVALS_PER_ROUTE,
    );
    expect(rows.filter((r) => r.routeShortName === "SIM33C")).toHaveLength(
      MAX_ARRIVALS_PER_ROUTE,
    );
    expect(rows).toHaveLength(MAX_ARRIVALS_PER_ROUTE * 2);
  });

  it("dedupes live and scheduled for the same trip at one stop", () => {
    const trip = "Weekday-trip-1";
    const data: StopMonitoringPayload = {
      responseTimestamp: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      arrivals: [
        {
          ...sim3cArrival(12, "v-sched"),
          tripId: trip,
          trackingState: "scheduled",
          vehicleRef: null,
          expectedArrivalTime: null,
          aimedArrivalTime: "2026-12-09T18:00:00Z",
        },
        {
          ...sim3cArrival(8, "v-live"),
          tripId: `MTA NYCT_${trip}`,
          trackingState: "live",
        },
      ],
      alerts: [],
    };
    const rows = scopedStopArrivals(data);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.trackingState).toBe("live");
  });

  it("respects highlightRoute with the same per-line cap", () => {
    const data: StopMonitoringPayload = {
      responseTimestamp: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      arrivals: [
        sim3cArrival(5, "a"),
        sim3cArrival(10, "b"),
        sim3cArrival(15, "c"),
        sim3cArrival(20, "d"),
        { ...sim3cArrival(15, "c"), routeShortName: "SIM33" },
      ],
      alerts: [],
    };
    expect(scopedStopArrivals(data, "SIM3C")).toHaveLength(MAX_ARRIVALS_PER_ROUTE);
  });

  it("keeps drop-off visits at a stop where nobody can board", () => {
    const data: StopMonitoringPayload = {
      responseTimestamp: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      arrivals: [
        {
          ...simArrival("SIM3C", 6, "drop-1"),
          directionId: 1,
          destinationName: "Port Richmond",
        },
      ],
      alerts: [],
    };
    const rows = scopedStopArrivals(data, undefined, {
      stopId: "200586",
      routeDirectionBoardStops: { SIM3C: { "0": ["200537"], "1": [] } },
      routeDirectionAlightStops: { SIM3C: { "0": [], "1": ["200586"] } },
      routeDirectionPatterns: {
        SIM3C: {
          "0": [{ patternId: "a", stopIds: ["200537"] }],
          "1": [{ patternId: "b", stopIds: ["200586"] }],
        },
      },
      stops: {
        "200537": { name: "BOARD", lat: 40.613, lon: -74.122 },
        "200586": { name: "DROP", lat: 40.613, lon: -74.123 },
      },
    }, "all");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.routeShortName).toBe("SIM3C");
  });
});