import { describe, expect, it } from "vitest";
import { haversineMeters } from "../config/geo";
import {
  findNearbySimStops,
  scopedSimStopIds,
} from "../config/nearby-sim-stops";
import { gtfsSchedule } from "../src/gtfs/schedule-data";

describe("scopedSimStopIds", () => {
  it("includes only SIM-scoped routes", () => {
    const ids = scopedSimStopIds(gtfsSchedule);
    expect(ids.size).toBeGreaterThan(100);
    const sample = [...ids][0];
    expect(gtfsSchedule.stops?.[sample]?.name).toBeTruthy();
  });
});

describe("findNearbySimStops", () => {
  it("returns Staten Island pickups toward Manhattan within 0.75 mi", () => {
  const lat = 40.6149;
  const lon = -74.1345;
    const { commute, stops } = findNearbySimStops(gtfsSchedule, lat, lon);
    expect(commute).toBe("to_city");
    expect(stops.length).toBeGreaterThan(0);
    for (const row of stops) {
      expect(row.directionLabel).toBe("To Manhattan");
      expect(row.distanceMeters).toBeLessThanOrEqual(0.75 * 1609.344 + 1);
    }
    const sorted = [...stops].sort(
      (a, b) => a.distanceMeters - b.distanceMeters,
    );
    expect(stops.map((s) => s.stopId)).toEqual(sorted.map((s) => s.stopId));
  });

  it("returns nearest stops without a distance cap when nearMiles is null", () => {
    const lat = 40.6437;
    const lon = -74.0777;
    const { stops } = findNearbySimStops(gtfsSchedule, lat, lon, null, 5);
    expect(stops.length).toBeGreaterThan(0);
    expect(stops.length).toBeLessThanOrEqual(5);
    expect(stops[0].distanceMeters).toBeGreaterThan(0.75 * 1609.344);
  });

  it("excludes stops on the wrong borough side", () => {
    const lat = 40.748;
    const lon = -73.986;
    const { commute, stops } = findNearbySimStops(gtfsSchedule, lat, lon);
    expect(commute).toBe("from_city");
    for (const row of stops) {
      expect(row.directionLabel).toBe("To Staten Island");
      const dist = haversineMeters(lat, lon, row.lat, row.lon);
      expect(dist).toBeLessThanOrEqual(0.75 * 1609.344 + 1);
    }
  });
});