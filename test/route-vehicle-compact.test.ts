import { describe, expect, it } from "vitest";
import { routeVehicleToCompact } from "../client/lib/route-vehicle-compact";
import type { VehiclePosition } from "../client/lib/types";

describe("routeVehicleToCompact", () => {
  it("maps directionId and lineRef for map pointers", () => {
    const row: VehiclePosition = {
      vehicleRef: "x",
      lineRef: "MTA NYCT_SIM3C",
      routeShortName: "SIM3C",
      directionId: 1,
      destinationName: "Staten Island",
      lat: 40.61,
      lon: -74.08,
      currentStopName: null,
      numberOfStopsAway: null,
      distanceFromStopMeters: null,
      proximityText: null,
      occupancy: null,
      trackingState: "live",
      observationAgeSeconds: 5,
    };
    const compact = routeVehicleToCompact(row, "SIM3C", "MTA NYCT_SIM3C");
    expect(compact?.directionId).toBe(1);
    expect(compact?.lineRef).toBe("MTA NYCT_SIM3C");
  });
});