import { describe, expect, it } from "vitest";
import {
  filterLineFeaturesByRouteVisibility,
  filterStopFeaturesByRouteVisibility,
  routeVisibilityOnMap,
} from "../client/lib/map-active-visibility.ts";

describe("routeVisibilityOnMap", () => {
  const active = new Set(["SIM22", "SIM8"]);

  it("returns null when activity is unknown", () => {
    expect(routeVisibilityOnMap(null, false, null)).toBeNull();
  });

  it("returns null when showing inactive lines", () => {
    expect(routeVisibilityOnMap(active, true, null)).toBeNull();
  });

  it("returns null when no routes are active so the map stays usable", () => {
    expect(routeVisibilityOnMap(new Set(), false, null)).toBeNull();
  });

  it("hides inactive routes except the selected one", () => {
    const visible = routeVisibilityOnMap(active, false, "SIM1")!;
    expect(visible("SIM22")).toBe(true);
    expect(visible("SIM1")).toBe(true);
    expect(visible("SIM34")).toBe(false);
  });
});

describe("feature filters", () => {
  const lines = {
    type: "FeatureCollection" as const,
    features: [
      { type: "Feature" as const, properties: { route: "SIM1" }, geometry: { type: "LineString" as const, coordinates: [[0, 0], [1, 1]] } },
      { type: "Feature" as const, properties: { route: "SIM22" }, geometry: { type: "LineString" as const, coordinates: [[0, 0], [1, 1]] } },
    ],
  };
  const stops = {
    type: "FeatureCollection" as const,
    features: [
      { type: "Feature" as const, properties: { routes: ["SIM1"] }, geometry: { type: "Point" as const, coordinates: [0, 0] } },
      { type: "Feature" as const, properties: { routes: ["SIM22", "SIM34"] }, geometry: { type: "Point" as const, coordinates: [1, 1] } },
    ],
  };

  it("drops line and stop features for hidden routes", () => {
    const keep = (r: string) => r === "SIM22";
    expect(filterLineFeaturesByRouteVisibility(lines, keep).features).toHaveLength(1);
    expect(
      filterStopFeaturesByRouteVisibility(stops, keep).features.map(
        (f) => f.properties?.routes,
      ),
    ).toEqual([["SIM22", "SIM34"]]);
  });
});