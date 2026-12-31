import { describe, expect, it } from "vitest";
import {
  effectiveLineFilter,
  lineFilterAllows,
  lineFilterPredicate,
  sameLineFilter,
  toggleLineFilterRoute,
} from "../config/line-filter";
import { findNearbyForTravelFilter, scopedSimStopIds } from "../config/nearby-sim-stops";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import { filterMonitoringByRoutes } from "../client/lib/nearby-feed-display";
import {
  filterLineFeaturesByRoutes,
  filterOverlapSetsByRoutes,
  filterStopFeaturesByRoutes,
} from "../client/lib/map-line-filter";
import type { StopMonitoringPayload } from "../client/lib/types";

describe("line filter state", () => {
  it("no filter allows every route", () => {
    expect(lineFilterAllows([], "SIM22")).toBe(true);
    expect(lineFilterPredicate([])).toBeUndefined();
    expect(lineFilterAllows(["SIM1"], "SIM22")).toBe(false);
    expect(lineFilterPredicate(["SIM1"])!("SIM1")).toBe(true);
  });

  it("toggles routes in route-number order", () => {
    expect(toggleLineFilterRoute(["SIM33"], "SIM3C")).toEqual(["SIM3C", "SIM33"]);
    expect(toggleLineFilterRoute(["SIM3C", "SIM33"], "SIM3C")).toEqual(["SIM33"]);
    expect(sameLineFilter(["SIM1"], ["SIM1"])).toBe(true);
    expect(sameLineFilter(["SIM1"], [])).toBe(false);
  });

  it("an opened route always shows, and no filter stays no filter", () => {
    expect(effectiveLineFilter(["SIM8"], "SIM22", null)).toEqual(["SIM8", "SIM22"]);
    expect(effectiveLineFilter([], "SIM22")).toEqual([]);
  });
});

describe("line filter in Nearby", () => {
  it("only keeps stops boardable on a picked line", () => {
    const all = scopedSimStopIds(gtfsSchedule, "to_city");
    const sim3c = scopedSimStopIds(gtfsSchedule, "to_city", (r) => r === "SIM3C");
    expect(sim3c.size).toBeGreaterThan(0);
    expect(sim3c.size).toBeLessThan(all.size);
    for (const id of sim3c) expect(all.has(id)).toBe(true);
  });

  it("nearby search respects the filter (including the nearest-stops fallback)", () => {
    // Victory Blvd / Mountainview Av: SIM3, SIM3C and SIM34 board here.
    const at = { lat: 40.6135, lon: -74.1235 };
    const sim22Only = findNearbyForTravelFilter(
      gtfsSchedule, at.lat, at.lon, "all", undefined, undefined, (r) => r === "SIM22",
    );
    const unfiltered = findNearbyForTravelFilter(gtfsSchedule, at.lat, at.lon, "all");
    expect(unfiltered.stops.length).toBeGreaterThan(0);
    const sim22Stops = scopedSimStopIds(gtfsSchedule, undefined, (r) => r === "SIM22");
    for (const stop of sim22Only.stops) expect(sim22Stops.has(stop.stopId)).toBe(true);
  });

  it("drops arrivals on other lines", () => {
    const row = {
      arrivals: [{ routeShortName: "SIM3C" }, { routeShortName: "SIM34" }],
    } as unknown as StopMonitoringPayload;
    const out = filterMonitoringByRoutes({ a: row, b: null }, (r) => r === "SIM3C");
    expect(out.a!.arrivals.map((a) => a.routeShortName)).toEqual(["SIM3C"]);
    expect(out.b).toBeNull();
    expect(filterMonitoringByRoutes({ a: row }, undefined).a).toBe(row);
  });
});

describe("line filter on the map", () => {
  const lines: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: ["SIM1", "SIM8"].map((route) => ({
      type: "Feature",
      properties: { route },
      geometry: { type: "LineString", coordinates: [] },
    })),
  };
  const stops: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [["SIM1"], ["SIM8", "SIM22"], []].map((routes) => ({
      type: "Feature",
      properties: { routes },
      geometry: { type: "Point", coordinates: [0, 0] },
    })),
  };

  it("keeps only picked lines and stops that serve one", () => {
    const allowed = (r: string) => r === "SIM22" || r === "SIM8";
    expect(filterLineFeaturesByRoutes(lines, allowed).features).toHaveLength(1);
    expect(filterStopFeaturesByRoutes(stops, allowed).features).toHaveLength(1);
    expect(filterLineFeaturesByRoutes(lines, undefined)).toBe(lines);
    expect(filterStopFeaturesByRoutes(stops, undefined)).toBe(stops);
  });
});

describe("filterOverlapSetsByRoutes", () => {
  it("drops hidden routes from shared streets without moving the sets", () => {
    const sets = ["SIM1 SIM3 SIM4", "SIM3 SIM4", "SIM1 SIM22"];
    expect(filterOverlapSetsByRoutes(sets, lineFilterPredicate(["SIM1"]))).toEqual(["SIM1", "", "SIM1"]);
    expect(filterOverlapSetsByRoutes(sets, undefined)).toBe(sets);
  });
});
