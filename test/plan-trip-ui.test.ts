import { describe, expect, it } from "vitest";
import { mapDiagnosis } from "../config/trip-plan-messages.ts";
import { minutesUntil, tripDurationMinutes } from "../client/lib/plan-trip.ts";
import type { Diagnosis } from "../shared/planner/types.ts";

const stop = {
  id: "202097",
  name: "ELTINGVILLE TRANSIT CENTER",
  lat: 40.560594,
  lon: -74.171242,
  mode: "bus",
  region: "si",
};

describe("mapDiagnosis", () => {
  it("maps missing stops and keeps nearest-stop actions", () => {
    const diagnosis: Diagnosis = {
      reason: "no_stops_end",
      nearestStart: { stop, distance: 40 },
      nearestEnd: { stop, distance: 800 },
      nextServiceAt: null,
    };
    const mapped = mapDiagnosis(diagnosis, false);
    expect(mapped.reason).toBe("no_stops_nearby");
    expect(mapped.noStopsNearbyEnd).toBe("destination");
    expect(mapped.nearestDestStop?.stopId).toBe("202097");
  });

  it("does not treat a missing schedule as no trips", () => {
    const mapped = mapDiagnosis(null, true);
    expect(mapped.reason).toBe("schedule_unavailable");
  });
});

describe("plan trip labels", () => {
  it("counts whole minutes and never invents a zero-length ride", () => {
    expect(minutesUntil(1_000, 1_000)).toBe(0);
    expect(minutesUntil(61_000, 1_000)).toBe(1);
    expect(
      tripDurationMinutes({
        id: "SIM4",
        leave: 0,
        arrive: 30_000,
        walkTo: 1,
        transferWalk: 0,
        walkFrom: 1,
        legs: [],
        next: [],
      }),
    ).toBe(1);
  });
});
