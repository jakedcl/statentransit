import { describe, expect, it } from "vitest";
import { getOffStops, rideArrival, rideStatus } from "../client/lib/ride-status.ts";
import type { StopArrival, VehiclePosition } from "../client/lib/types.ts";

const direction = {
  directionId: 0,
  directionLabel: "To Manhattan",
  stops: ["a", "b", "c", "d"].map((stopId) => ({
    stopId,
    name: `Stop ${stopId}`,
    lat: 40.6,
    lon: -74.1,
    dropOffOnly: false,
  })),
};
const bus = (nextStopId: string) =>
  ({ vehicleRef: "MTA NYCT_1", tripId: "MTA NYCT_t1", directionId: 0, nextStopId }) as VehiclePosition;
const arrival = (partial: Partial<StopArrival> = {}) =>
  ({
    vehicleRef: "MTA NYCT_1",
    tripId: "MTA NYCT_t1",
    numberOfStopsAway: 2,
    minutesAway: 6,
    expectedArrivalTime: null,
    ...partial,
  }) as StopArrival;

describe("ride status", () => {
  it("counts stops from the live feed, not the route's list", () => {
    expect(rideStatus(direction, bus("a"), "d", arrival())).toMatchObject({
      kind: "riding",
      stopsBefore: 2,
      minutes: 6,
    });
  });

  it("says next when either feed says so", () => {
    expect(rideStatus(direction, bus("d"), "d", null).kind).toBe("next");
    expect(rideStatus(direction, bus("c"), "d", arrival({ numberOfStopsAway: 0 })).kind).toBe("next");
  });

  it("says passed once the bus is beyond the stop or on its return trip", () => {
    expect(rideStatus(direction, bus("c"), "b", null).kind).toBe("passed");
    expect(rideStatus(direction, bus("c"), "other-direction", null).kind).toBe("passed");
  });

  it("does not guess when the bus is missing from the stop's feed", () => {
    expect(rideStatus(direction, bus("a"), "d", null).kind).toBe("unlisted");
  });

  it("ignores other buses and the same bus's later trip", () => {
    const other = arrival({ vehicleRef: "MTA NYCT_2" });
    const later = arrival({ tripId: "MTA NYCT_t2" });
    const mine = arrival();
    expect(rideArrival([other, later], bus("a"), "MTA NYCT_1")).toBeNull();
    expect(rideArrival([other, later, mine], bus("a"), "MTA NYCT_1")).toBe(mine);
  });

  it("offers only the stops still ahead", () => {
    expect(getOffStops(direction, bus("c"), "SIM1", null).map((s) => s.stopId)).toEqual(["c", "d"]);
  });
});
