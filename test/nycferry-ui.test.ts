import { describe, expect, it } from "vitest";
import { matchesFerryVehicle, ferryVehicleKey } from "../config/ferry-identity";
import {
  ferryLandingColor,
  ferryPlannerHint,
  ferryRouteColor,
  nearbyNycferryLanding,
  nycferryPlannerHint,
} from "../config/multimodal-hubs";
import {
  ferryDepartureStatus,
  ferryMinutesAway,
  upcomingFerryDepartures,
  type FerryDeparture,
} from "../client/lib/ferry-schedule";

const boats: FerryDeparture[] = [
  {
    tripId: "a",
    stopId: "nycf:137",
    destinationStopId: "nycf:87",
    departureTime: "2026-12-30T17:00:00.000Z",
    arrivalTime: "2026-12-30T17:25:00.000Z",
    serviceId: "weekday",
    serviceDate: "2026-12-30",
    status: "live",
  },
  {
    tripId: "b",
    stopId: "nycf:137",
    destinationStopId: "nycf:138",
    departureTime: "2026-12-30T17:30:00.000Z",
    arrivalTime: "2026-12-30T17:55:00.000Z",
    serviceId: "weekday",
    serviceDate: "2026-12-30",
    status: "scheduled",
  },
];

describe("NYC Ferry nearby geofence", () => {
  it("matches the St. George landing and ignores a mid-island point", () => {
    expect(nearbyNycferryLanding(40.646072, -74.074231)?.stopId).toBe("nycf:137");
    expect(nearbyNycferryLanding(40.6149, -74.1345)).toBeNull();
  });
});

describe("shared ferry departure helpers", () => {
  it("drops boats that already left and labels live vs scheduled", () => {
    const now = new Date("2026-12-30T17:10:00.000Z");
    expect(upcomingFerryDepartures(boats, now, 2).map((row) => row.tripId)).toEqual(["b"]);
    expect(ferryMinutesAway("2026-12-30T17:30:00.000Z", now)).toBe(20);
    expect(ferryDepartureStatus(boats[0]!)).toBe("live");
    expect(ferryDepartureStatus(boats[1]!)).toBe("scheduled");
  });
});

describe("shared ferry route colors and vehicle identity", () => {
  it("uses one color table for SI Ferry and NYC Ferry routes", () => {
    expect(ferryRouteColor("SIF")).toBe("#FF8330");
    expect(ferryRouteColor("SG")).toBe("#D0006F");
    expect(ferryRouteColor("ER")).toBe("#00839C");
  });

  it("colors a landing by its only route, and uses the default on shared docks", () => {
    expect(ferryLandingColor("nyc-dot-siferry")).toBe("#FF8330");
    expect(ferryLandingColor("nyc-ferry", ["ER"])).toBe("#00839C");
    expect(ferryLandingColor("nyc-ferry", ["SG"])).toBe("#D0006F");
    expect(ferryLandingColor("nyc-ferry", ["AS", "ER", "RS", "SB", "SG"])).toBe("#D0006F");
  });

  it("matches the same boat by vehicle id or trip id", () => {
    const boat = { vehicleId: "NYCF-9", tripId: "3212" };
    expect(ferryVehicleKey(boat)).toBe("NYCF-9");
    expect(matchesFerryVehicle(boat, "NYCF-9")).toBe(true);
    expect(matchesFerryVehicle(boat, "3212")).toBe(true);
    expect(matchesFerryVehicle(boat, "other")).toBe(false);
  });
});

describe("NYC Ferry planner hint", () => {
  it("mentions the St. George route between the landing and Lower Manhattan", () => {
    const hint = nycferryPlannerHint(
      { lat: 40.646072, lon: -74.074231 },
      { lat: 40.7075, lon: -74.011 },
    );
    expect(hint).toMatch(/NYC Ferry St\. George/i);
    expect(
      ferryPlannerHint(
        { lat: 40.6149, lon: -74.1345 },
        { lat: 40.7075, lon: -74.011 },
      ),
    ).toBeNull();
  });
});
