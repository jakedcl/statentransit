import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  addLineOverlaps,
  dedupeDistinctColorsInOrder,
  overlapSegments,
  type LonLat,
  type OverlapLineFeature,
} from "../config/line-overlaps";
import { routeMapColor } from "../config/route-palette";
import { activeRoutesSoon } from "../src/gtfs/timetable";
import { gtfsTimetable } from "../src/gtfs/timetable-data";
import { computeActiveRoutes } from "../client/lib/active-routes";
import {
  INACTIVE_LINE_COLOR,
  inactiveRouteColor,
  mutedColor,
  overlapStripeFeatures,
  stitchStripeFeatures,
  dedupeParallelStripeFeatures,
} from "../client/lib/network-line-style";
import {
  distinctOverlapDisplayColors,
  routeDisplayContext,
} from "../client/lib/route-line-display";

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

describe("dedupeDistinctColorsInOrder", () => {
  it("returns first-seen distinct colors in order", () => {
    expect(dedupeDistinctColorsInOrder(["#a", "#b", "#a", "#c", "#b"])).toEqual([
      "#a",
      "#b",
      "#c",
    ]);
  });
});

describe("distinctOverlapDisplayColors", () => {
  const unknownCtx = routeDisplayContext(null, false);

  it("4 lines with 3 same MTA blue -> 2 stripes", () => {
    const routes = ["SIM1", "SIM2", "SIM4", "SIM3"];
    expect(routeMapColor("SIM1")).toBe(routeMapColor("SIM2"));
    expect(routeMapColor("SIM1")).toBe(routeMapColor("SIM4"));
    expect(distinctOverlapDisplayColors(routes, unknownCtx)).toEqual([
      routeMapColor("SIM1"),
      routeMapColor("SIM3"),
    ]);
  });

  it("all same MTA color -> single solid stripe (n=1)", () => {
    const routes = ["SIM1", "SIM2", "SIM4"];
    expect(distinctOverlapDisplayColors(routes, unknownCtx)).toEqual([routeMapColor("SIM1")]);
  });

  it("dedupes many MTA hues in legend order before the stripe cap", () => {
    const routes = ["SIM1", "SIM2", "SIM3", "SIM4", "SIM5", "SIM15"];
    expect(distinctOverlapDisplayColors(routes, unknownCtx)).toEqual([
      routeMapColor("SIM1"),
      routeMapColor("SIM3"),
      routeMapColor("SIM5"),
    ]);
  });

  it("all grey when nothing is running (pill off)", () => {
    const ctx = routeDisplayContext(new Set(), false);
    expect(distinctOverlapDisplayColors(["SIM1", "SIM3", "SIM31", "SIM4"], ctx)).toEqual([
      INACTIVE_LINE_COLOR,
    ]);
  });

  it("collapses idle routes to one grey when the Inactive lines pill is off", () => {
    const ctx = routeDisplayContext(new Set(["SIM22"]), false);
    expect(distinctOverlapDisplayColors(["SIM1", "SIM3", "SIM4"], ctx)).toEqual([
      INACTIVE_LINE_COLOR,
    ]);
  });

  it("gives each distinct idle hue when the Inactive lines pill is on", () => {
    const ctx = routeDisplayContext(new Set(["SIM22"]), true);
    expect(distinctOverlapDisplayColors(["SIM1", "SIM3", "SIM4"], ctx)).toEqual([
      inactiveRouteColor(routeMapColor("SIM1")),
      inactiveRouteColor(routeMapColor("SIM3")),
    ]);
  });

  it("grey routes take no part in a shared street with running ones (pill off)", () => {
    const ctx = routeDisplayContext(new Set(["SIM3", "SIM4"]), false);
    expect(distinctOverlapDisplayColors(["SIM1", "SIM3", "SIM4"], ctx)).toEqual([
      routeMapColor("SIM3"),
      routeMapColor("SIM4"),
    ]);
  });

  it("one running route over grey ones is a single solid color, not striped with grey", () => {
    const ctx = routeDisplayContext(new Set(["SIM3"]), false);
    expect(distinctOverlapDisplayColors(["SIM1", "SIM3", "SIM4"], ctx)).toEqual([
      routeMapColor("SIM3"),
    ]);
  });

  it("favorites mode: muted (grey) routes drop out of the stripes too", () => {
    const ctx = routeDisplayContext(new Set(["SIM1", "SIM3", "SIM4"]), false, true, new Set(["SIM3"]));
    expect(distinctOverlapDisplayColors(["SIM1", "SIM3", "SIM4"], ctx)).toEqual([
      routeMapColor("SIM3"),
    ]);
  });
});

describe("overlapStripeFeatures", () => {
  it("uses deduped color count for n on shared streets", () => {
    const seg = {
      routes: ["SIM1", "SIM3", "SIM31", "SIM4"],
      coordinates: [A, B] as LonLat[],
    };
    const grey = overlapStripeFeatures([seg], routeDisplayContext(new Set(), false));
    expect(grey.features).toHaveLength(1);
    expect(grey.features[0].properties?.n).toBe(1);
    expect(grey.features[0].properties?.c0).toBe(INACTIVE_LINE_COLOR);

    const colored = overlapStripeFeatures([seg], routeDisplayContext(new Set(), true));
    expect(colored.features[0].properties?.n).toBeGreaterThan(1);
  });

  it("greys do not count toward n or take a stripe slot", () => {
    const seg = {
      routes: ["SIM1", "SIM3", "SIM31", "SIM4"],
      coordinates: [A, B] as LonLat[],
    };
    const mixed = overlapStripeFeatures([seg], routeDisplayContext(new Set(["SIM3"]), false));
    expect(mixed.features[0].properties?.n).toBe(1);
    expect(mixed.features[0].properties?.c0).toBe(routeMapColor("SIM3"));
  });

  it("joins touching slices that share the same stripe colors", () => {
    const joined = overlapStripeFeatures(
      [
        { routes: ["SIM1", "SIM3"], coordinates: [A, B] },
        { routes: ["SIM1", "SIM3"], coordinates: [B, C] },
      ],
      routeDisplayContext(null, false),
    );
    expect(joined.features).toHaveLength(1);
    expect(joined.features[0].geometry).toMatchObject({ type: "LineString" });
    expect((joined.features[0].geometry as GeoJSON.LineString).coordinates).toHaveLength(3);
  });
});

describe("stitchStripeFeatures", () => {
  const stripe = (
    coordinates: LonLat[],
    colors: [string, string] = ["#1575C5", "#F9A70D"],
  ): GeoJSON.Feature<GeoJSON.LineString> => ({
    type: "Feature",
    properties: { n: 2, c0: colors[0], c1: colors[1], m0: colors[0], m1: colors[1] },
    geometry: { type: "LineString", coordinates },
  });

  it("does not join slices whose colors differ", () => {
    const out = stitchStripeFeatures([
      stripe([A, B], ["#1575C5", "#F9A70D"]),
      stripe([B, C], ["#1575C5", "#EA72C0"]),
    ]);
    expect(out).toHaveLength(2);
  });
});

describe("dedupeParallelStripeFeatures", () => {
  it("drops a shorter reverse copy that sits on the same street", () => {
    const long: GeoJSON.Feature<GeoJSON.LineString> = {
      type: "Feature",
      properties: { n: 2, c0: "#1575C5", c1: "#F9A70D", m0: "#1575C5", m1: "#F9A70D" },
      geometry: { type: "LineString", coordinates: [A, B, C, D] },
    };
    const reverse: GeoJSON.Feature<GeoJSON.LineString> = {
      type: "Feature",
      properties: { n: 2, c0: "#1575C5", c1: "#F9A70D", m0: "#1575C5", m1: "#F9A70D" },
      geometry: { type: "LineString", coordinates: [D, C] },
    };
    const kept = dedupeParallelStripeFeatures([reverse, long]);
    expect(kept).toHaveLength(1);
    expect((kept[0].geometry.coordinates as LonLat[]).length).toBe(4);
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
    const muted = mutedColor(routeMapColor("SIM6"));
    expect(muted).toMatch(/^#[0-9a-f]{6}$/);
    expect(muted).not.toBe("#b42318");
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(muted.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0xb4 - 0x18);
  });

  it("differs from inactiveRouteColor so selection-dim and idle-colored read separately", () => {
    const base = routeMapColor("SIM3");
    expect(inactiveRouteColor(base)).not.toBe(mutedColor(base));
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
