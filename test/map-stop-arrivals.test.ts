import { describe, expect, it } from "vitest";
import { mergeMapStopArrivals } from "../client/lib/map-stop-arrivals";
import type { StopArrival, StopMonitoringPayload } from "../client/lib/types";

function arrival(fields: Partial<StopArrival> = {}): StopArrival {
  return {
    lineRef: "MTA NYCT_SIM3C",
    routeShortName: "SIM3C",
    destinationName: "Midtown",
    minutesAway: 3,
    expectedArrivalTime: "2026-12-02T22:16:01Z",
    aimedArrivalTime: null,
    distanceFromStopMeters: null,
    numberOfStopsAway: null,
    proximityText: null,
    occupancy: null,
    trackingState: "live",
    vehicleRecordedAtTime: null,
    vehicleRef: null,
    schedulePunctuality: null,
    scheduleDeltaMinutes: null,
    observationAgeSeconds: null,
    ...fields,
  };
}

function atStop(stopCode: string, ...arrivals: StopArrival[]): StopMonitoringPayload {
  return { stopCode, responseTimestamp: "", fetchedAt: "", arrivals, alerts: [] };
}

describe("merged map stop arrivals", () => {
  it("merges trips in the same time bucket and retains distinct vehicles", () => {
    const rows = mergeMapStopArrivals([
      atStop("1", arrival({ tripId: "t1" }), arrival({ vehicleRef: "v1" })),
      atStop(
        "2",
        arrival({ tripId: "t1", expectedArrivalTime: "2026-12-02T22:16:09Z" }),
        arrival({ vehicleRef: "v2" }),
      ),
    ]).get("SIM3C");
    expect(rows?.map((row) => row.tripId ?? row.vehicleRef)).toEqual(["t1", "v1", "v2"]);
  });

  it("uses route, destination and minutes when the feed supplies no trip or vehicle ID", () => {
    const rows = mergeMapStopArrivals([
      atStop("1", arrival({ destinationName: "Midtown" })),
      atStop(
        "2",
        arrival({ destinationName: "Staten Island" }),
        arrival({
          minutesAway: 12,
          destinationName: "Midtown",
          expectedArrivalTime: "2026-12-02T22:28:01Z",
        }),
      ),
    ]).get("SIM3C");
    expect(rows?.map((row) => row.minutesAway)).toEqual([3, 3, 12]);
  });
});
