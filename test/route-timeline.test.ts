import { describe, expect, it } from "vitest";
import {
  busMinutesLabel,
  defaultDirectionId,
  nextStopIndex,
  passengerLabel,
  placeVehicles,
  vehicleNumber,
} from "../client/lib/route-timeline";
import type { RouteLayoutDirection, VehiclePosition } from "../client/lib/types";

const stop = (stopId: string, name: string) => ({
  stopId,
  name,
  lat: 40.6,
  lon: -74,
  dropOffOnly: false,
});

const toCity: RouteLayoutDirection = {
  directionId: 0,
  directionLabel: "To Manhattan",
  stops: [stop("1", "A ST/1 AV"), stop("2", "B ST/2 AV"), stop("3", "C ST/3 AV")],
};
const toSi: RouteLayoutDirection = {
  directionId: 1,
  directionLabel: "To Staten Island",
  stops: [stop("3", "C ST/3 AV"), stop("2", "B ST/2 AV"), stop("4", "D ST/4 AV")],
};
const directions = [toCity, toSi];

function bus(partial: Partial<VehiclePosition>): VehiclePosition {
  return {
    vehicleRef: "MTA NYCT_1",
    routeShortName: "SIM1",
    directionId: 0,
    destinationName: "MIDTOWN",
    currentStopName: null,
    numberOfStopsAway: 0,
    distanceFromStopMeters: null,
    proximityText: null,
    occupancy: null,
    trackingState: "live",
    observationAgeSeconds: 5,
    ...partial,
  };
}

describe("route timeline helpers", () => {
  it("strips the agency from the vehicle number", () => {
    expect(vehicleNumber("MTA NYCT_1697")).toBe("1697");
    expect(vehicleNumber("1697")).toBe("1697");
    expect(vehicleNumber(null)).toBeNull();
  });

  it("matches the next stop by id, then by name", () => {
    expect(nextStopIndex(toCity.stops, { nextStopId: "2", currentStopName: null })).toBe(1);
    expect(nextStopIndex(toCity.stops, { nextStopId: null, currentStopName: "C st / 3 av" })).toBe(2);
    expect(nextStopIndex(toCity.stops, { nextStopId: "99", currentStopName: "Nowhere" })).toBe(-1);
  });

  it("places each bus under its next stop in its own direction, closest first", () => {
    const a = bus({ vehicleRef: "a", nextStopId: "2", proximityText: "3 stops away", numberOfStopsAway: 3 });
    const b = bus({ vehicleRef: "b", nextStopId: "2", proximityText: "approaching" });
    const c = bus({ vehicleRef: "c", directionId: 1, nextStopId: "2" });
    const d = bus({ vehicleRef: "d", nextStopId: "77", currentStopName: "Nowhere" });
    const placed = placeVehicles(toCity, directions, [a, b, c, d]);
    expect(placed.byStop.get(1)?.map((v) => v.vehicleRef)).toEqual(["b", "a"]);
    expect(placed.unplaced.map((v) => v.vehicleRef)).toEqual(["d"]);
    expect(placeVehicles(toSi, directions, [a, b, c, d]).byStop.get(1)?.map((v) => v.vehicleRef)).toEqual(["c"]);
  });

  it("infers a missing direction from the stops", () => {
    const e = bus({ vehicleRef: "e", directionId: null, nextStopId: "4" });
    expect(placeVehicles(toSi, directions, [e]).byStop.get(2)?.[0]?.vehicleRef).toBe("e");
  });

  it("opens on the selected bus's direction, else the commute side", () => {
    const b = bus({ vehicleRef: "b", directionId: 1, nextStopId: "2" });
    expect(defaultDirectionId(directions, [b], "b", "to_city")).toBe(1);
    expect(defaultDirectionId(directions, [b], null, "to_city")).toBe(0);
    expect(defaultDirectionId(directions, [b], "missing", "from_city")).toBe(1);
    expect(defaultDirectionId([], [], null, "to_city")).toBeNull();
  });

  it("labels minutes and passengers", () => {
    expect(busMinutesLabel(0)).toBe("<1 min");
    expect(busMinutesLabel(3)).toBe("3 min");
    expect(busMinutesLabel(null)).toBeNull();
    expect(passengerLabel({ passengerCount: 11 })).toBe("~11 passengers");
    expect(passengerLabel({ passengerCount: 1 })).toBe("~1 passenger");
    expect(passengerLabel(null)).toBeNull();
  });
});
