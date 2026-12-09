import { describe, expect, it } from "vitest";
import {
  dedupeNearbyStopsByRouteSet,
  filterArrivalsForVehicleOwners,
  vehicleOwnerStopIds,
} from "../config/nearby-display-dedupe";
describe("nearby display dedupe", () => {
  it("drops a farther stop with the same route set on the same direction", () => {
    const rows = dedupeNearbyStopsByRouteSet(
      [
        { stopId: "near", distanceMeters: 100 },
        { stopId: "far", distanceMeters: 250 },
      ],
      0,
      {
        SIM33: { "0": ["near", "far"], "1": [] },
        SIM7: { "0": ["near", "far"], "1": [] },
      },
    );
    expect(rows.map((r) => r.stopId)).toEqual(["near"]);
  });

  it("keeps a stop when it adds a route the closer one lacks", () => {
    const rows = dedupeNearbyStopsByRouteSet(
      [
        { stopId: "a", distanceMeters: 10 },
        { stopId: "b", distanceMeters: 20 },
      ],
      0,
      {
        SIM7: { "0": ["a"], "1": [] },
        SIM9: { "0": ["a", "b"], "1": [] },
      },
    );
    expect(rows.map((r) => r.stopId)).toEqual(["a", "b"]);
  });

  it("shows each live vehicle only on the nearest stop", () => {
    const owners = vehicleOwnerStopIds(
      [
        { stopId: "near", distanceMeters: 10 },
        { stopId: "far", distanceMeters: 200 },
      ],
      {
        near: {
          arrivals: [
            { vehicleRef: "bus-1", trackingState: "live" },
            { vehicleRef: "bus-2", trackingState: "live" },
          ],
        },
        far: {
          arrivals: [{ vehicleRef: "bus-1", trackingState: "live" }],
        },
      },
    );
    expect(owners.get("bus-1")).toBe("near");
    expect(owners.get("bus-2")).toBe("near");
    const farArrivals = filterArrivalsForVehicleOwners(
      [{ vehicleRef: "bus-1", trackingState: "live" }],
      "far",
      owners,
    );
    expect(farArrivals).toHaveLength(0);
  });
});