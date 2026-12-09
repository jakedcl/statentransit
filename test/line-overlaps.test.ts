import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  addLineOverlaps,
  mergeOverlapSegments,
  overlapSegments,
  stripeColors,
  subtractOverlapRanges,
  type LonLat,
  type OverlapLineFeature,
} from "../config/line-overlaps";
import { routeMapColor } from "../config/route-palette";
import { activeRoutesSoon } from "../src/gtfs/timetable";
import { gtfsTimetable } from "../src/gtfs/timetable-data";
import { computeActiveRoutes } from "../client/lib/active-routes";
import { mutedColor } from "../client/lib/network-line-style";

function feature(route: string, coordinates: LonLat[]): OverlapLineFeature {
  return {
    type: "Feature",
    properties: { route, dir: 0, color: routeMapColor(route) },
    geometry: { type: "LineString", coordinates },
  };
}

// A -> B -> C -> D along one street; SIM1 and SIM3 share B->D, SIM31 shares C->D too.
const A: LonLat = [-74.0, 40.7];
const B: LonLat = [-74.001, 40.7];
const C: LonLat = [-74.002, 40.7];
const D: LonLat = [-74.003, 40.7];
const E: LonLat = [-74.003, 40.701];

describe("addLineOverlaps", () => {
  const { features, overlapSets } = addLineOverlaps([
    feature("SIM1", [A, B, C, D]),
    feature("SIM3", [B, C, D, E]),
    feature("SIM31", [C, D]),
  ]);

  it("tags shared stretches on every feature that traverses them", () => {
    const raw = overlapSegments(features, overlapSets);
    expect(raw.map((s) => [s.routes, s.coordinates])).toEqual([
      [["SIM1", "SIM3", "SIM31"], [B, C, D]],
      [["SIM1", "SIM3", "SIM31"], [B, C, D]],
      [["SIM1", "SIM3", "SIM31"], [C, D]],
    ]);
    const segs = mergeOverlapSegments(raw);
    expect(segs.length).toBeGreaterThanOrEqual(1);
    for (const seg of segs) {
      expect(seg.routes).toEqual(["SIM1", "SIM3", "SIM31"]);
      expect(seg.coordinates.length).toBeGreaterThanOrEqual(2);
    }
    expect(features[1].properties.ov).toBeDefined();
    expect(features[2].properties.ov).toBeDefined();
  });

  it("ignores edges used by a single route", () => {
    const solo = addLineOverlaps([feature("SIM1", [A, B]), feature("SIM3", [C, D])]);
    expect(solo.overlapSets).toEqual([]);
    expect(solo.features[0].properties.ov).toBeUndefined();
  });

  it("does not count two directions of one route as an overlap", () => {
    const same = addLineOverlaps([feature("SIM1", [A, B, C]), feature("SIM1", [C, B, A])]);
    expect(same.overlapSets).toEqual([]);
  });
});

describe("mergeOverlapSegments", () => {
  it("chains collinear slices and drops parallel duplicates", () => {
    const routes = ["SIM1", "SIM3"];
    const segs = mergeOverlapSegments([
      { routes, coordinates: [A, B] },
      { routes, coordinates: [B, C] },
      { routes, coordinates: [A, B] },
      { routes, coordinates: [C, D] },
    ]);
    expect(segs.map((s) => s.coordinates)).toEqual([[A, B, C, D]]);
  });
});

describe("subtractOverlapRanges", () => {
  it("removes owned overlap vertices from base geometry", () => {
    const geom = subtractOverlapRanges(
      { type: "LineString", coordinates: [A, B, C, D, E] },
      [0, 1, 2, 0],
    );
    expect(geom).toEqual({ type: "LineString", coordinates: [D, E] });
  });
});

describe("stripeColors", () => {
  const all = () => true;
  it("collapses identical colors: SIM1/SIM3/SIM31 alternate red/blue, not red/blue/blue", () => {
    const colors = stripeColors(["SIM1", "SIM3", "SIM31"], all, routeMapColor);
    expect(colors).toEqual([routeMapColor("SIM1"), routeMapColor("SIM3")]);
  });

  it("leaves routes that are not running out unless a grey is given", () => {
    const active = (r: string) => r !== "SIM1";
    expect(stripeColors(["SIM1", "SIM3", "SIM4"], active, routeMapColor)).toEqual([
      routeMapColor("SIM3"),
      routeMapColor("SIM4"),
    ]);
    expect(stripeColors(["SIM1", "SIM3"], () => false, routeMapColor)).toEqual([]);
  });

  it("gives idle routes one grey stripe among the running colors", () => {
    const active = (r: string) => r === "SIM3" || r === "SIM4";
    expect(
      stripeColors(["SIM1", "SIM2", "SIM3", "SIM4"], active, routeMapColor, 4, "#999"),
    ).toEqual(["#999", routeMapColor("SIM3"), routeMapColor("SIM4")]);
  });

  it("caps the number of stripes", () => {
    const routes = ["SIM1", "SIM2", "SIM3", "SIM4", "SIM5", "SIM15"];
    expect(stripeColors(routes, all, routeMapColor)).toHaveLength(4);
  });
});

describe("committed lines artifact", () => {
  const artifact = JSON.parse(
    readFileSync(join(import.meta.dirname, "../src/data/network-map-lines.json"), "utf8"),
  );
  it("tags shared streets with route sets of two or more routes", () => {
    expect(artifact.overlapSets.length).toBeGreaterThan(20);
    for (const set of artifact.overlapSets as string[]) {
      expect(new Set(set.split(" ")).size).toBeGreaterThan(1);
    }
    const segs = overlapSegments(artifact.lines.features, artifact.overlapSets);
    expect(segs.length).toBeGreaterThan(100);
    for (const s of segs) expect(s.coordinates.length).toBeGreaterThanOrEqual(2);
  });
});

describe("mutedColor", () => {
  it("keeps the hue but is lighter and less saturated than the route color", () => {
    const muted = mutedColor("#B42318");
    expect(muted).toMatch(/^#[0-9a-f]{6}$/);
    expect(muted).not.toBe("#b42318");
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(muted.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0xb4 - 0x18);
  });
});

describe("computeActiveRoutes", () => {
  it("is unknown (null) until a source answers", () => {
    expect(computeActiveRoutes(null, null)).toBeNull();
  });

  it("uses vehicles alone when the schedule fetch failed", () => {
    expect([...computeActiveRoutes([{ route: "SIM1" }], null)!]).toEqual(["SIM1"]);
  });

  it("unions vehicles with scheduled-active routes", () => {
    const set = computeActiveRoutes([{ route: "SIM1" }], ["SIM2", "SIM34"])!;
    expect([...set].sort()).toEqual(["SIM1", "SIM2", "SIM34"]);
  });

  it("uses the schedule alone when the vehicles feed is unknown", () => {
    expect([...computeActiveRoutes(null, ["SIM2"])!]).toEqual(["SIM2"]);
  });
});

describe("activeRoutesSoon", () => {
  // 2026-12-09 (Wed) 12:30 and 07:00 in New York.
  const noon = new Date("2026-12-09T17:30:00Z");
  const morning = new Date("2026-12-09T12:00:00Z");

  it("covers many routes, not only the favorites", () => {
    const routes = activeRoutesSoon(gtfsTimetable, morning);
    expect(routes.length).toBeGreaterThan(5);
    expect(routes.some((r) => !["SIM3", "SIM31", "SIM33", "SIM33C", "SIM34", "SIM35"].includes(r))).toBe(true);
  });

  it("drops peak-only routes at midday", () => {
    const midday = activeRoutesSoon(gtfsTimetable, noon);
    const peak = activeRoutesSoon(gtfsTimetable, morning);
    expect(midday.length).toBeLessThan(peak.length);
  });
});
