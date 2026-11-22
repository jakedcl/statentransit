import { describe, expect, it } from "vitest";
import {
  findNearestStopForRoute,
  haversineMeters,
} from "../src/gtfs/near-stops";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";

const miniBundle = {
  stops: {
    A: { name: "Near stop", lat: 40.615, lon: -74.135 },
    B: { name: "Far stop", lat: 40.62, lon: -74.15 },
  },
  routeDirectionStops: {
    SIM3: { 0: ["A", "B"] },
  },
} as unknown as GtfsScheduleBundle;

describe("haversineMeters", () => {
  it("returns zero for identical points", () => {
    expect(haversineMeters(40.61, -74.13, 40.61, -74.13)).toBe(0);
  });

  it("orders Victory Blvd area stops sensibly", () => {
    const victory = { lat: 40.6149, lon: -74.1345 };
    const a = haversineMeters(victory.lat, victory.lon, 40.615, -74.135);
    const b = haversineMeters(victory.lat, victory.lon, 40.62, -74.15);
    expect(a).toBeLessThan(b);
  });
});

describe("findNearestStopForRoute", () => {
  it("picks the closest stop on the route", () => {
    const hit = findNearestStopForRoute(
      miniBundle,
      "SIM3",
      0,
      40.6149,
      -74.1345,
    );
    expect(hit?.stopId).toBe("A");
    expect(hit?.walkMinutes).toBeGreaterThanOrEqual(1);
  });
});