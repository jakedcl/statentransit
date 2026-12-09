import { describe, expect, it } from "vitest";
import { dedupeTripPlanOptions } from "../config/trip-plan-display-dedupe";

const base = {
  routeShortName: "SIM3C",
  directionId: 0 as const,
  patternStopIds: ["s1", "s2", "boardA", "boardB", "s5"],
  pathStopIds: ["boardA", "s5"],
  boardLat: 40.61,
  boardLon: -74.13,
  totalMinutesEstimate: 25,
};

describe("trip plan display dedupe", () => {
  it("drops a neighboring board stop on the same route when live vehicles overlap", () => {
    const options = dedupeTripPlanOptions([
      {
        ...base,
        boardStopId: "boardA",
        walkToMinutes: 2,
        nextArrivals: [
          { vehicleRef: "1644", trackingState: "live" },
        ],
      },
      {
        ...base,
        boardStopId: "boardB",
        boardLat: 40.6102,
        boardLon: -74.1298,
        walkToMinutes: 5,
        nextArrivals: [
          { vehicleRef: "1644", trackingState: "live" },
        ],
      },
    ]);
    expect(options).toHaveLength(1);
    expect(options[0].boardStopId).toBe("boardA");
  });

  it("never assigns the same live bus to two cards", () => {
    const options = dedupeTripPlanOptions([
      {
        ...base,
        boardStopId: "boardA",
        walkToMinutes: 2,
        nextArrivals: [{ vehicleRef: "100", trackingState: "live" }],
      },
      {
        ...base,
        routeShortName: "SIM8",
        boardStopId: "other",
        boardLat: 40.7,
        boardLon: -74.0,
        walkToMinutes: 1,
        nextArrivals: [{ vehicleRef: "100", trackingState: "live" }],
      },
    ]);
    const vehicles = options.flatMap((o) =>
      o.nextArrivals
        .filter((a) => a.trackingState === "live" && a.vehicleRef)
        .map((a) => a.vehicleRef),
    );
    expect(new Set(vehicles).size).toBe(vehicles.length);
  });
});