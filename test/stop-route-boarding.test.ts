import { describe, expect, it } from "vitest";
import { boardRoutesAtStopForDirection } from "../config/stop-route-service.ts";
import { gtfsSchedule } from "../src/gtfs/schedule-data.ts";
import { isInRouteScope } from "../config/scope.ts";

describe("Richmond Av/Victory Blvd boarding", () => {
  it("allows Manhattan-bound pickups but not Staten Island drop-off rows at 200400", () => {
    expect(gtfsSchedule.routeDirectionBoardStops).toBeTruthy();
    const toManhattan = boardRoutesAtStopForDirection(
      "200400",
      0,
      gtfsSchedule,
      isInRouteScope,
    );
    expect(toManhattan.length).toBeGreaterThan(0);
    expect(toManhattan).toEqual(expect.arrayContaining(["SIM4", "SIM8"]));

    const toSi = boardRoutesAtStopForDirection(
      "200400",
      1,
      gtfsSchedule,
      isInRouteScope,
    );
    expect(toSi).not.toContain("SIM33");
    expect(toSi).not.toContain("SIM33C");
  });
});