import { describe, expect, it } from "vitest";
import {
  filterPlanApproachingBuses,
  isPlanApproachingBus,
  vehicleRelativeToBoard,
} from "../config/plan-trip-vehicles";

const pattern = ["s1", "s2", "s3", "boardA", "s5", "boardB", "s7", "alight"];

const planA = {
  routeShortName: "SIM3C",
  directionId: 0 as const,
  boardStopId: "boardA",
  pathStopIds: ["boardA", "s5", "boardB", "s7", "alight"],
  patternStopIds: pattern,
};

const planB = {
  ...planA,
  boardStopId: "boardB",
  pathStopIds: ["boardB", "s7", "alight"],
};

describe("plan trip vehicle filter", () => {
  it("drops other routes and opposite directions", () => {
    expect(
      isPlanApproachingBus(
        {
          routeShortName: "SIM8",
          directionId: 0,
          nextStopId: "boardA",
          trackingState: "live",
        },
        planA,
      ),
    ).toBe(false);
    expect(
      isPlanApproachingBus(
        {
          routeShortName: "SIM3C",
          directionId: 1,
          nextStopId: "boardA",
          trackingState: "live",
        },
        planA,
      ),
    ).toBe(false);
  });

  it("splits buses by boarding stop on the same pattern", () => {
    const vehicles = [
      {
        routeShortName: "SIM3C",
        directionId: 0 as const,
        nextStopId: "boardA",
        trackingState: "live",
        vehicleRef: "1644",
        minutesAway: 0.5,
        numberOfStopsAway: 0,
      },
      {
        routeShortName: "SIM3C",
        directionId: 0 as const,
        nextStopId: "s3",
        trackingState: "live",
        vehicleRef: "1742",
        minutesAway: 4,
        numberOfStopsAway: 2,
      },
      {
        routeShortName: "SIM3C",
        directionId: 0 as const,
        nextStopId: "s5",
        trackingState: "live",
        vehicleRef: "passed-a",
        minutesAway: 1,
        numberOfStopsAway: 0,
      },
    ];
    const atA = filterPlanApproachingBuses(vehicles, planA);
    const atB = filterPlanApproachingBuses(vehicles, planB);
    expect(atA.map((v) => v.vehicleRef)).toEqual(["1644", "1742"]);
    expect(atB.map((v) => v.vehicleRef)).toEqual(["1644", "1742", "passed-a"]);
    expect(atA.map((v) => v.vehicleRef)).not.toContain("passed-a");
    expect(atA.find((v) => v.vehicleRef === "1644")?.numberOfStopsAway).toBe(0);
    expect(atA.find((v) => v.vehicleRef === "1742")?.numberOfStopsAway).toBe(1);
    expect(atB.find((v) => v.vehicleRef === "1644")?.numberOfStopsAway).toBe(2);
    expect(atB.find((v) => v.vehicleRef === "1644")!.minutesAway!).toBeGreaterThanOrEqual(5);
    expect(atB.find((v) => v.vehicleRef === "1742")?.numberOfStopsAway).toBe(3);
  });

  it("recomputes stops away from the card board stop", () => {
    const rel = vehicleRelativeToBoard(
      {
        routeShortName: "SIM3C",
        directionId: 0,
        nextStopId: "s3",
        trackingState: "live",
        minutesAway: 4,
        numberOfStopsAway: 2,
      },
      planA,
    );
    expect(rel.numberOfStopsAway).toBe(1);
    expect(rel.proximityText).toBe("1 stop away");
    const relB = vehicleRelativeToBoard(
      {
        routeShortName: "SIM3C",
        directionId: 0,
        nextStopId: "s3",
        trackingState: "live",
        minutesAway: 4,
        numberOfStopsAway: 2,
      },
      planB,
    );
    expect(relB.numberOfStopsAway).toBe(3);
    expect(relB.proximityText).toBe("3 stops away");
  });

  it("drops buses that have passed the boarding stop", () => {
    expect(
      isPlanApproachingBus(
        {
          routeShortName: "SIM3C",
          directionId: 0,
          nextStopId: "s7",
          trackingState: "live",
        },
        planB,
      ),
    ).toBe(false);
  });
});