import { describe, expect, it } from "vitest";
import { tripPlanNoRouteDetail } from "../config/trip-plan-messages";

describe("tripPlanNoRouteDetail", () => {
  it("explains when service exists later", () => {
    expect(
      tripPlanNoRouteDetail("not_running", undefined, null, null, "Next service 5:55 AM"),
    ).toContain("running on this trip right now");
    expect(
      tripPlanNoRouteDetail("not_running", undefined, null, null, "Next service 5:55 AM"),
    ).toContain("Next service 5:55 AM");
  });

  it("names the nearest scoped stop when nothing is walkable", () => {
    const stop = {
      stopId: "404942",
      stopName: "E 23 ST / BROADWAY",
      lat: 40.74,
      lon: -73.99,
      distanceMeters: 400,
      walkMinutes: 6,
      routes: ["SIM3"],
    };
    const detail = tripPlanNoRouteDetail(
      "no_stops_nearby",
      "destination",
      null,
      stop,
      null,
    );
    expect(detail).toContain("destination");
    expect(detail).toContain("0.2 mi");
  });

  it("names the start when that end is too far from SIM", () => {
    const start = {
      stopId: "201236",
      stopName: "CEBRA AV/SAINT PAULS AV",
      lat: 40.63,
      lon: -74.08,
      distanceMeters: 1900,
      walkMinutes: 26,
      routes: ["SIM30"],
    };
    const detail = tripPlanNoRouteDetail(
      "no_stops_nearby",
      "start",
      start,
      null,
      null,
    );
    expect(detail).toContain("starting");
    expect(detail).toContain("CEBRA");
  });

  it("says which services SimBus does not cover", () => {
    expect(tripPlanNoRouteDetail(undefined, undefined, null, null, null)).toBe(
      "SimBus doesn't cover the subway, local buses or the Staten Island Railway.",
    );
  });
});