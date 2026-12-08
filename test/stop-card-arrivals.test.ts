import { describe, expect, it } from "vitest";
import { scopedStopArrivals } from "../client/lib/stop-card-arrivals";
import type { StopMonitoringPayload } from "../client/lib/types";

function sim3cArrival(minutesAway: number, vehicleRef: string) {
  return {
    routeShortName: "SIM3C",
    destinationName: "MIDTOWN",
    minutesAway,
    vehicleRef,
    trackingState: "live" as const,
  };
}

describe("scopedStopArrivals", () => {
  it("returns every upcoming visit for a route with no per-line cap", () => {
    const data: StopMonitoringPayload = {
      responseTimestamp: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      arrivals: [3, 8, 14, 21, 29].map((m, i) => sim3cArrival(m, `v${i}`)),
      alerts: [],
    };
    const rows = scopedStopArrivals(data);
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.routeShortName === "SIM3C")).toBe(true);
    expect(rows.map((r) => r.minutesAway)).toEqual([3, 8, 14, 21, 29]);
  });

  it("respects highlightRoute without truncating", () => {
    const data: StopMonitoringPayload = {
      responseTimestamp: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      arrivals: [
        sim3cArrival(5, "a"),
        sim3cArrival(10, "b"),
        { ...sim3cArrival(15, "c"), routeShortName: "SIM33" },
      ],
      alerts: [],
    };
    expect(scopedStopArrivals(data, "SIM3C")).toHaveLength(2);
  });
});