import { describe, expect, it } from "vitest";
import {
  mergeCompactVehicles,
  toCompactVehicle,
} from "../src/mta/compact-vehicles";
import type { VehiclePosition } from "../src/mta/types";

function vehicle(partial: Partial<VehiclePosition>): VehiclePosition {
  return {
    vehicleRef: "v1",
    lineRef: "MTA NYCT_SIM3C",
    routeShortName: "SIM3C",
    directionId: 1,
    destinationName: "Staten Island",
    lat: 40.61,
    lon: -74.08,
    bearing: 90,
    recordedAtTime: null,
    trackingState: "live",
    occupancy: { summary: "Many Seats" },
    currentStopName: "Victory Blvd",
    numberOfStopsAway: 2,
    distanceFromStopMeters: 120,
    proximityText: null,
    nextStopId: null,
    minutesAway: null,
    observationAgeSeconds: 15,
    ...partial,
  };
}

describe("toCompactVehicle", () => {
  it("drops non-SIM routes", () => {
    expect(
      toCompactVehicle(vehicle({ routeShortName: "S61" })),
    ).toBeNull();
  });

  it("drops stale and coordinate-less vehicles", () => {
    expect(toCompactVehicle(vehicle({ lat: NaN }))).toBeNull();
    expect(
      toCompactVehicle(vehicle({ observationAgeSeconds: 9999 })),
    ).toBeNull();
    const ok = toCompactVehicle(vehicle({}));
    expect(ok?.route).toBe("SIM3C");
    expect(ok?.lineRef).toBe("MTA NYCT_SIM3C");
    expect(ok?.directionId).toBe(1);
    expect(ok?.bearing).toBe(90);
    expect(ok?.occupancy).toBe("Many Seats");
  });
});

describe("mergeCompactVehicles", () => {
  it("dedupes by vehicle id", () => {
    const a = toCompactVehicle(vehicle({ vehicleRef: "same" }));
    const b = toCompactVehicle(vehicle({ vehicleRef: "same", lat: 40.62 }));
    const merged = mergeCompactVehicles([
      a ? [a] : [],
      b ? [b] : [],
    ]);
    expect(merged).toHaveLength(1);
  });
});