import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_STRIPES,
  addLineOverlaps,
  overlapSegments,
  stripeColors,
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
} from "../client/lib/network-line-style";
import {
  dedupeDistinctColorsInOrder,
  distinctOverlapDisplayColors,
  overlapDisplayColors,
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

describe("stripeColors", () => {
  const all = () => true;
  it("collapses identical colors when routes share a palette color", () => {
    const colors = stripeColors(["SIM1", "SIM3", "SIM31"], all, routeMapColor);
    expect(colors).toEqual([
      routeMapColor("SIM1"),
      routeMapColor("SIM3"),
      routeMapColor("SIM31"),
    ]);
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
      stripeColors(["SIM1", "SIM2", "SIM3", "SIM4"], active, routeMapColor, 4, { grey: "#999" }),
    ).toEqual(["#999", routeMapColor("SIM3"), routeMapColor("SIM4")]);
  });

  it("dedupes MTA palette colors before the stripe cap", () => {
    const routes = ["SIM1", "SIM2", "SIM3", "SIM4", "SIM5", "SIM15"];
    expect(stripeColors(routes, all, routeMapColor)).toEqual([
      routeMapColor("SIM1"),
      routeMapColor("SIM3"),
      routeMapColor("SIM5"),
    ]);
  });

  it("collapses many inactive routes to one grey", () => {
    const idle = () => false;
    expect(
      stripeColors(["SIM1", "SIM3", "SIM31", "SIM4"], idle, routeMapColor, 4, {
        grey: INACTIVE_LINE_COLOR,
      }),
    ).toEqual([INACTIVE_LINE_COLOR]);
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
  const allRunning = () => true;
  const unknownCtx = routeDisplayContext(null, false);

  it("4 lines with 3 same MTA blue -> 2 stripes", () => {
    const routes = ["SIM1", "SIM2", "SIM4", "SIM3"];
    expect(routeMapColor("SIM1")).toBe(routeMapColor("SIM2"));
    expect(routeMapColor("SIM1")).toBe(routeMapColor("SIM4"));
    expect(distinctOverlapDisplayColors(routes, allRunning, unknownCtx)).toEqual([
      routeMapColor("SIM1"),
      routeMapColor("SIM3"),
    ]);
  });

  it("all same MTA color -> single solid stripe (n=1)", () => {
    const routes = ["SIM1", "SIM2", "SIM4"];
    expect(distinctOverlapDisplayColors(routes, allRunning, unknownCtx)).toEqual([
      routeMapColor("SIM1"),
    ]);
  });

  it("all grey when nothing is running (pill off)", () => {
    const noneRunning = () => false;
    const ctx = routeDisplayContext(new Set(["SIM22"]), false);
    expect(
      distinctOverlapDisplayColors(["SIM1", "SIM3", "SIM31", "SIM4"], noneRunning, ctx),
    ).toEqual([INACTIVE_LINE_COLOR]);
  });

  it("mixed active and grey (pill off)", () => {
    const activeOnSegment = new Set(["SIM3", "SIM4"]);
    const isActive = (r: string) => activeOnSegment.has(r);
    const ctx = routeDisplayContext(activeOnSegment, false);
    expect(distinctOverlapDisplayColors(["SIM1", "SIM3", "SIM4"], isActive, ctx)).toEqual([
      INACTIVE_LINE_COLOR,
      routeMapColor("SIM3"),
      routeMapColor("SIM4"),
    ]);
  });
});

describe("overlapDisplayColors", () => {
  const noneRunning = () => false;
  const activeSet = new Set(["SIM22"]);

  const colors = (
    routes: string[],
    isActive: (r: string) => boolean,
    showRouteColors: boolean,
  ) =>
    overlapDisplayColors(
      routes,
      isActive,
      routeDisplayContext(activeSet, showRouteColors),
      undefined,
      MAX_STRIPES,
    );

  it("collapses idle routes to one grey when the Route colors pill is off", () => {
    expect(colors(["SIM1", "SIM3", "SIM4"], noneRunning, false)).toEqual([
      INACTIVE_LINE_COLOR,
    ]);
  });

  it("gives each distinct idle hue when the Route colors pill is on", () => {
    const list = colors(["SIM1", "SIM3", "SIM4"], noneRunning, true);
    expect(list).toEqual([
      inactiveRouteColor(routeMapColor("SIM1")),
      inactiveRouteColor(routeMapColor("SIM3")),
    ]);
  });

  it("mixes running colors with one grey stripe for idle overlap (pill off)", () => {
    const activeOnSegment = new Set(["SIM3", "SIM4"]);
    const isActive = (r: string) => activeOnSegment.has(r);
    expect(
      overlapDisplayColors(
        ["SIM1", "SIM3", "SIM4"],
        isActive,
        routeDisplayContext(activeOnSegment, false),
      ),
    ).toEqual([INACTIVE_LINE_COLOR, routeMapColor("SIM3"), routeMapColor("SIM4")]);
  });
});

describe("overlapStripeFeatures", () => {
  it("uses deduped color count for n on shared streets", () => {
    const seg = {
      routes: ["SIM1", "SIM3", "SIM31", "SIM4"],
      coordinates: [A, B] as LonLat[],
    };
    const noneRunning = () => false;
    const grey = overlapStripeFeatures(
      [seg],
      noneRunning,
      routeDisplayContext(new Set(), false),
    );
    expect(grey.features).toHaveLength(1);
    expect(grey.features[0].properties?.n).toBe(1);
    expect(grey.features[0].properties?.c0).toBe(INACTIVE_LINE_COLOR);

    const colored = overlapStripeFeatures(
      [seg],
      noneRunning,
      routeDisplayContext(new Set(), true),
    );
    expect(colored.features[0].properties?.n).toBeGreaterThan(1);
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
