import { describe, expect, it } from "vitest";
import { haversineMeters } from "../config/geo";
import {
  directionLabelForSimStop,
  findNearbySimStops,
  scopedSimStopIds,
} from "../config/nearby-sim-stops";
import { gtfsSchedule } from "../src/gtfs/schedule-data";

describe("directionLabelForSimStop", () => {
  it("matches nearby card copy for paired Victory Blvd stops", () => {
    const stop = gtfsSchedule.stops?.["200537"];
    expect(stop).toBeTruthy();
    expect(
      directionLabelForSimStop("200537", "all", gtfsSchedule, stop!),
    ).toBe("To Manhattan");
    const { stops } = findNearbySimStops(gtfsSchedule, stop!.lat, stop!.lon);
    const row = stops.find((s) => s.stopId === "200537");
    expect(row?.directionLabel).toBe("To Manhattan");
  });
});

describe("scopedSimStopIds", () => {
  it("includes every stop where riders can board on SIM express routes", () => {
    const ids = scopedSimStopIds(gtfsSchedule);
    expect(ids.size).toBeGreaterThanOrEqual(300);
    expect(Object.keys(gtfsSchedule.routeDirectionStops ?? {}).length).toBeGreaterThan(20);
    const sample = [...ids][0];
    expect(gtfsSchedule.stops?.[sample]?.name).toBeTruthy();
    expect(ids.has("404240")).toBe(true);
  });
});

describe("direction filtering", () => {
  it("never lists a stop that only serves buses heading the other way", () => {
    const toCity = scopedSimStopIds(gtfsSchedule, "to_city");
    const fromCity = scopedSimStopIds(gtfsSchedule, "from_city");
    expect(toCity.has("403311")).toBe(false);
    expect(fromCity.has("403311")).toBe(true);
  });

  it("omits drop-off-only stops even when they appear on inbound patterns", () => {
    // Watchogue Rd / Smith Ct is drop-off only for every route/direction there.
    const all = scopedSimStopIds(gtfsSchedule);
    expect(all.has("203165")).toBe(false);
    const { stops } = findNearbySimStops(gtfsSchedule, 40.6215, -74.1308);
    expect(stops.some((s) => s.stopId === "203165")).toBe(false);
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

  it("lists separate Broadway Worth and Thomas stops near Worth & Thomas St", () => {
    const { commute, stops } = findNearbySimStops(gtfsSchedule, 40.7166, -74.0056);
    expect(commute).toBe("from_city");
    const worth = stops.find((s) => s.stopId === "404208");
    const thomas = stops.filter(
      (s) => s.stopId === "905216" || s.stopId === "400163",
    );
    expect(worth?.name).toMatch(/WORTH/i);
    expect(thomas).toHaveLength(2);
    for (const row of thomas) {
      expect(row.name).toMatch(/THOMAS/i);
    }
    const routesAt = (stopId: string) => {
      const found: string[] = [];
      const byRoute = gtfsSchedule.routeDirectionStops ?? {};
      for (const [route, dirs] of Object.entries(byRoute)) {
        for (const ids of Object.values(dirs)) {
          if (ids.includes(stopId)) found.push(route);
        }
      }
      return found;
    };
    expect(routesAt("404208")).toContain("SIM3C");
    expect(routesAt("905216")).toContain("SIM33C");
    expect(routesAt("400163")).toContain("SIM34");
  });

  it("returns nearest stops without a distance cap when nearMiles is null", () => {
    const lat = 40.6437;
    const lon = -74.0777;
    const { stops } = findNearbySimStops(gtfsSchedule, lat, lon, null, 5);
    expect(stops.length).toBeGreaterThan(0);
    expect(stops.length).toBeLessThanOrEqual(5);
    expect(stops[0].distanceMeters).toBeGreaterThan(0.75 * 1609.344);
  });

  it("lists separate Liberty and Cortlandt Broadway cards near Financial District", () => {
    const lat = 40.709;
    const lon = -74.011;
    const { commute, stops } = findNearbySimStops(gtfsSchedule, lat, lon);
    expect(commute).toBe("from_city");
    for (const stopId of ["404221", "404934", "403971", "404240"]) {
      const row = stops.find((s) => s.stopId === stopId);
      expect(row, stopId).toBeDefined();
    }
    expect(stops.find((s) => s.stopId === "404240")!.name).toMatch(/CORTLANDT/i);
    expect(stops.find((s) => s.stopId === "404934")!.name).toMatch(/LIBERTY/i);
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
describe("findNearbyOrNearestSimStops", () => {
  it("keeps the 0.5 mi list when stops are in range", async () => {
    const { findNearbyOrNearestSimStops } = await import("../config/nearby-sim-stops");
    const result = findNearbyOrNearestSimStops(gtfsSchedule, 40.6149, -74.1345);
    expect(result.beyondRange).toBe(false);
    expect(result.stops.length).toBeGreaterThan(0);
  });

  it("returns the nearest three, sorted, when nothing is within 0.5 mi (St George ferry)", async () => {
    const { findNearbyOrNearestSimStops, findNearbySimStops: strict } = await import("../config/nearby-sim-stops");
    const lat = 40.6437;
    const lon = -74.0735;
    expect(strict(gtfsSchedule, lat, lon).stops).toHaveLength(0);
    const result = findNearbyOrNearestSimStops(gtfsSchedule, lat, lon);
    expect(result.beyondRange).toBe(true);
    expect(result.stops).toHaveLength(3);
    const distances = result.stops.map((s) => s.distanceMeters);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(distances[0]).toBeGreaterThan(0.5 * 1609.344);
  });
});
