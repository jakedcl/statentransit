import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sortSimRouteShortNames } from "../config/scope";
import {
  WHITE_LABEL_MIN_CONTRAST,
  contrastRatio,
  routeChipTextColor,
  routeMapColor,
  groupRoutesForLegend,
  routeLegendGroup,
  legendRouteOrder,
  ROUTE_GROUP_COLORS,
  MTA_ROUTE_GROUPS,
  routeUsesPaletteFallback,
} from "../config/route-palette";
import { INACTIVE_LINE_COLOR } from "../client/lib/network-line-style";

const timetableRoutes = JSON.parse(
  readFileSync(join(import.meta.dirname, "../src/data/gtfs-timetable.json"), "utf8"),
).r as string[];

const parseHex = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const RED = routeMapColor("SIM6");

describe("MTA route palette", () => {
  it("assigns every GTFS SIM route to a group with an explicit color (no fallback)", () => {
    for (const route of timetableRoutes) {
      expect(routeUsesPaletteFallback(route)).toBe(false);
      expect(routeMapColor(route)).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("lists each route in exactly one group", () => {
    const seen = new Set<string>();
    for (const group of MTA_ROUTE_GROUPS) {
      for (const route of group.routes) {
        expect(seen.has(route)).toBe(false);
        seen.add(route);
      }
    }
    expect(sortSimRouteShortNames([...seen])).toEqual(
      sortSimRouteShortNames(timetableRoutes),
    );
  });

  it("C variants share their partner route color", () => {
    expect(routeMapColor("SIM1C")).toBe(routeMapColor("SIM1"));
    expect(routeMapColor("SIM3C")).toBe(routeMapColor("SIM3"));
    expect(routeMapColor("SIM4C")).toBe(routeMapColor("SIM4"));
    expect(routeMapColor("SIM33C")).toBe(routeMapColor("SIM33"));
  });

  it("SIM10 uses the Midtown purple group", () => {
    expect(routeLegendGroup("SIM10")).toBe("Midtown – Purple");
    expect(routeMapColor("SIM10")).toBe("#8C2B99");
  });

  it("meets WCAG AA contrast (4.5:1) for pill text on every group color but red", () => {
    for (const bgHex of Object.values(ROUTE_GROUP_COLORS)) {
      if (bgHex === RED) continue;
      const bg = parseHex(bgHex);
      const fg = parseHex(routeChipTextColor(bgHex));
      expect(contrastRatio(bg, fg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("uses white on red, and keeps black on the other bright colors", () => {
    expect(routeChipTextColor(RED)).toBe("#ffffff");
    expect(contrastRatio(parseHex(RED), [255, 255, 255])).toBeGreaterThanOrEqual(
      WHITE_LABEL_MIN_CONTRAST,
    );
    for (const route of ["SIM5", "SIM7", "SIM8", "SIM23"]) {
      expect(routeChipTextColor(routeMapColor(route)), route).toBe("#000000");
    }
  });

  it("keeps inactive line grey distinct from every group color", () => {
    for (const bgHex of Object.values(ROUTE_GROUP_COLORS)) {
      expect(bgHex.toLowerCase()).not.toBe(INACTIVE_LINE_COLOR.toLowerCase());
    }
    expect(routeMapColor("SIM1")).not.toBe(INACTIVE_LINE_COLOR);
    expect(new Set(Object.values(ROUTE_GROUP_COLORS)).has(INACTIVE_LINE_COLOR)).toBe(false);
  });

  it("orders legend routes by MTA group then route id", () => {
    const ordered = legendRouteOrder(timetableRoutes);
    expect(ordered).toHaveLength(timetableRoutes.length);
    expect(new Set(ordered).size).toBe(timetableRoutes.length);
    expect(ordered).toEqual(
      groupRoutesForLegend(timetableRoutes).flatMap((g) => g.routes),
    );
    const firstDowntownBlue = ordered.indexOf("SIM1");
    const firstMidtownPurple = ordered.indexOf("SIM3");
    expect(firstDowntownBlue).toBeLessThan(firstMidtownPurple);
  });
});

describe("routeMapColor samples", () => {
  const SAMPLE = ["SIM1", "SIM5", "SIM7", "SIM8", "SIM23", "SIM6", "SIM3"];

  it("picks readable chip text on route colors", () => {
    for (const route of SAMPLE) {
      const bg = routeMapColor(route);
      const fg = routeChipTextColor(bg);
      expect(["#ffffff", "#111827", "#000000"].includes(fg)).toBe(true);
      expect(contrastRatio(parseHex(bg), parseHex(fg))).toBeGreaterThanOrEqual(
        bg === RED ? WHITE_LABEL_MIN_CONTRAST : 4.5,
      );
    }
  });
});