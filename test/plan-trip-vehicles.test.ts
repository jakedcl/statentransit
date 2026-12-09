import { describe, expect, it } from "vitest";
import {
  filterPlanApproachingBuses,
  isPlanApproachingBus,
} from "../config/plan-trip-vehicles";

const plan = {
  routeShortName: "SIM31",
  directionId: 0 as const,
  boardStopId: "100",
  pathStopIds: ["100", "101", "102"],
};

describe("plan trip vehicle filter", () => {
  it("drops other routes and opposite directions", () => {
    expect(
      isPlanApproachingBus(
        { routeShortName: "SIM8", directionId: 0, nextStopId: "100", trackingState: "live" },
        plan,
      ),
    ).toBe(false);
    expect(
      isPlanApproachingBus(
        { routeShortName: "SIM31", directionId: 1, nextStopId: "100", trackingState: "live" },
        plan,
      ),
    ).toBe(false);
  });

  it("keeps buses approaching the board and before it", () => {
    expect(
      isPlanApproachingBus(
        { routeShortName: "SIM31", directionId: 0, nextStopId: "100", trackingState: "live" },
        plan,
      ),
    ).toBe(true);
    expect(
      isPlanApproachingBus(
        { routeShortName: "SIM31", directionId: 0, nextStopId: "050", trackingState: "live" },
        plan,
      ),
    ).toBe(true);
  });

  it("drops buses that have passed the boarding stop", () => {
    expect(
      isPlanApproachingBus(
        { routeShortName: "SIM31", directionId: 0, nextStopId: "101", trackingState: "live" },
        plan,
      ),
    ).toBe(false);
  });

  it("filters a list", () => {
    const vehicles = [
      { routeShortName: "SIM31", directionId: 0 as const, nextStopId: "100", trackingState: "live" },
      { routeShortName: "SIM31", directionId: 0 as const, nextStopId: "101", trackingState: "live" },
      { routeShortName: "SIM31", directionId: 1 as const, nextStopId: "100", trackingState: "live" },
    ];
    expect(filterPlanApproachingBuses(vehicles, plan)).toHaveLength(1);
  });
});