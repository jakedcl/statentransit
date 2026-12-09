import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  addLineOverlaps,
  overlapSegments,
  stripeColors,
  type LonLat,
  type OverlapLineFeature,
} from "../config/line-overlaps";
import { routeMapColor } from "../config/route-palette";
import { computeActiveRoutes, routeStatusIsActive } from "../client/lib/active-routes";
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

  it("tags each shared stretch once, on the first feature that has it", () => {
    const segs = overlapSegments(features, overlapSets);
    // B-C and C-D differ in route set, so two stretches; nothing is listed twice.
    expect(segs.map((s) => [s.routes, s.coordinates])).toEqual([
      [["SIM1", "SIM3"], [B, C]],
      [["SIM1", "SIM3", "SIM31"], [C, D]],
    ]);
    expect(features[1].properties.ov).toBeUndefined();
    expect(features[2].properties.ov).toBeUndefined();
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

describe("stripeColors", () => {
  const all = () => true;
  it("collapses identical colors: SIM1/SIM3/SIM31 alternate red/blue, not red/blue/blue", () => {
    const colors = stripeColors(["SIM1", "SIM3", "SIM31"], all, routeMapColor);
    expect(colors).toEqual([routeMapColor("SIM1"), routeMapColor("SIM3")]);
  });

  it("leaves routes that are not running out", () => {
    const active = (r: string) => r !== "SIM1";
    expect(stripeColors(["SIM1", "SIM3", "SIM4"], active, routeMapColor)).toEqual([
      routeMapColor("SIM3"),
      routeMapColor("SIM4"),
    ]);
    expect(stripeColors(["SIM1", "SIM3"], () => false, routeMapColor)).toEqual([]);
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
  const status = (shortName: string, over: Partial<Parameters<typeof routeStatusIsActive>[0]> = {}) => ({
    shortName,
    running: false,
    firstBusLabel: null,
    todayFirstMinutes: null,
    todayLastMinutes: null,
    ...over,
  });
  // 2024-01-15 12:00 in New York = 17:00Z.
  const noon = new Date("2024-01-15T17:00:00Z");

  it("is unknown (null) until a source answers", () => {
    expect(computeActiveRoutes(null, null, noon)).toBeNull();
  });

  it("uses vehicles alone when the status fetch failed", () => {
    expect([...computeActiveRoutes([{ route: "SIM1" }], null, noon)!]).toEqual(["SIM1"]);
  });

  it("adds running routes and those starting within 30 minutes", () => {
    const set = computeActiveRoutes(
      [{ route: "SIM1" }],
      [
        status("SIM2", { running: true }),
        status("SIM3", { todayFirstMinutes: 12 * 60 + 20 }),
        status("SIM4", { todayFirstMinutes: 12 * 60 + 45 }),
        status("SIM5", { todayFirstMinutes: 11 * 60 }),
      ],
      noon,
    )!;
    expect([...set].sort()).toEqual(["SIM1", "SIM2", "SIM3"]);
  });

  it("uses the schedule alone when the vehicles feed is unknown", () => {
    const set = computeActiveRoutes(null, [status("SIM2", { running: true })], noon)!;
    expect([...set]).toEqual(["SIM2"]);
  });
});
