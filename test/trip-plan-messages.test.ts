import { describe, expect, it } from "vitest";
import { tripPlanNoRouteDetail } from "../config/trip-plan-messages";

describe("tripPlanNoRouteDetail", () => {
  it("explains when service exists later", () => {
    expect(
      tripPlanNoRouteDetail("not_running", null, "Next service 5:55 AM"),
    ).toContain("running on this trip right now");
    expect(
      tripPlanNoRouteDetail("not_running", null, "Next service 5:55 AM"),
    ).toContain("Next service 5:55 AM");
  });

  it("names the nearest scoped stop when nothing is walkable", () => {
    const detail = tripPlanNoRouteDetail("no_stops_nearby", {
      stopId: "404942",
      stopName: "E 23 ST / BROADWAY",
      lat: 40.74,
      lon: -73.99,
      distanceMeters: 400,
      walkMinutes: 6,
      routes: ["SIM3"],
    }, null);
    expect(detail).toContain("Nearest SIM stop");
    expect(detail).toContain("0.2 mi");
  });
});