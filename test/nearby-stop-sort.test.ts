import { describe, expect, it } from "vitest";
import {
  SERVICE_WINDOW_MINUTES,
  sortNearbyStopsByService,
  stopHasServiceWithinMinutes,
  stopNextServiceLabel,
} from "../client/lib/nearby-stop-service";
import type { NearbySimStop, StopMonitoringPayload } from "../client/lib/types";

const now = new Date("2026-12-04T15:00:00.000Z");

function stop(
  id: string,
  distanceMeters: number,
): NearbySimStop {
  return {
    stopId: id,
    name: id,
    lat: 40.6,
    lon: -74.1,
    walkMinutes: 1,
    distanceMeters,
    directionLabel: "To Manhattan",
  };
}

function monitoring(
  minutesAway: number | null,
  route = "SIM1",
): StopMonitoringPayload {
  const ms = minutesAway != null ? now.getTime() + minutesAway * 60_000 : now.getTime();
  return {
    stopCode: "1",
    responseTimestamp: now.toISOString(),
    fetchedAt: now.toISOString(),
    alerts: [],
    arrivals: [
      {
        lineRef: "MTA NYCT__SIM1",
        routeShortName: route,
        destinationName: "Midtown",
        expectedArrivalTime:
          minutesAway != null ? new Date(ms).toISOString() : null,
        aimedArrivalTime: new Date(ms + 2 * 60_000).toISOString(),
        minutesAway,
        distanceFromStopMeters: null,
        numberOfStopsAway: null,
        proximityText: null,
        occupancy: null,
        trackingState: "live",
        vehicleRecordedAtTime: now.toISOString(),
        vehicleRef: "v1",
        schedulePunctuality: null,
        scheduleDeltaMinutes: null,
        observationAgeSeconds: 10,
      },
    ],
  };
}

describe("sortNearbyStopsByService", () => {
  it("puts soon-service stops first, each tier by walking distance", () => {
    const stops = [stop("far-soon", 500), stop("near-later", 100), stop("near-soon", 150)];
    const mon: Record<string, StopMonitoringPayload | null> = {
      "far-soon": monitoring(20),
      "near-soon": monitoring(45),
      "near-later": monitoring(SERVICE_WINDOW_MINUTES + 30),
    };
    expect(
      sortNearbyStopsByService(stops, mon, { monitoringLoading: false, now }).map(
        (s) => s.stopId,
      ),
    ).toEqual(["near-soon", "far-soon", "near-later"]);
  });

  it("keeps distance order while monitoring is loading", () => {
    const stops = [stop("b", 300), stop("a", 100)];
    const mon = { a: monitoring(5), b: monitoring(90) };
    expect(
      sortNearbyStopsByService(stops, mon, { monitoringLoading: true, now }).map(
        (s) => s.stopId,
      ),
    ).toEqual(["a", "b"]);
  });
});

describe("stopNextServiceLabel", () => {
  it("shows minutes when a bus is within the soon window", () => {
    expect(stopNextServiceLabel(monitoring(12), now)).toBe("12 min");
  });

  it("shows clock time when the next bus is outside the soon window", () => {
    const payload = monitoring(SERVICE_WINDOW_MINUTES + 8);
    expect(stopNextServiceLabel(payload, now)).toBe("11:08 AM");
  });
});

describe("stopHasServiceWithinMinutes", () => {
  it("uses aimed time when minutesAway is missing", () => {
    const payload = monitoring(null);
    payload.arrivals[0].minutesAway = null;
    payload.arrivals[0].expectedArrivalTime = null;
    payload.arrivals[0].aimedArrivalTime = new Date(
      now.getTime() + 50 * 60_000,
    ).toISOString();
    expect(stopHasServiceWithinMinutes(payload, 60, now)).toBe(true);
    payload.arrivals[0].aimedArrivalTime = new Date(
      now.getTime() + 90 * 60_000,
    ).toISOString();
    expect(stopHasServiceWithinMinutes(payload, 60, now)).toBe(false);
  });
});
describe("sortNearbyStopsByService order: soonest (Downtown hub)", () => {
  it("orders stops by their next bus, not by distance", () => {
    const stops = [stop("near", 50), stop("mid", 300), stop("far", 900)];
    const data = {
      near: monitoring(14),
      mid: monitoring(3),
      far: monitoring(7),
    };
    const sorted = sortNearbyStopsByService(stops, data, { now, order: "soonest" });
    expect(sorted.map((s) => s.stopId)).toEqual(["mid", "far", "near"]);
  });

  it("puts stops with nothing coming last, by distance", () => {
    const stops = [stop("a", 400), stop("b", 100), stop("c", 200)];
    const empty: StopMonitoringPayload = { ...monitoring(5), arrivals: [] };
    const data = { a: monitoring(9), b: empty, c: { ...empty } };
    const sorted = sortNearbyStopsByService(stops, data, { now, order: "soonest" });
    expect(sorted.map((s) => s.stopId)).toEqual(["a", "b", "c"]);
  });

  it("keeps distance order while times are loading", () => {
    const stops = [stop("far", 900), stop("near", 50)];
    const sorted = sortNearbyStopsByService(stops, {}, {
      now,
      order: "soonest",
      monitoringLoading: true,
    });
    expect(sorted.map((s) => s.stopId)).toEqual(["near", "far"]);
  });
});
