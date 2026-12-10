import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  routeChipTextColor,
  routeFamilyColor,
  routeMapColor,
  groupRoutesForLegend,
  routeLegendGroup,
  legendRouteOrder,
  ROUTE_FAMILY_COLORS,
} from "../config/route-palette";

const SAMPLE_SIM_ROUTES = [
  "SIM1",
  "SIM1C",
  "SIM3",
  "SIM3C",
  "SIM31",
  "SIM22",
  "SIM30",
];

describe("routeMapColor", () => {
  it("uses one color per SIM family", () => {
    expect(routeMapColor("SIM3")).toBe(routeMapColor("SIM3C"));
    expect(routeMapColor("SIM3")).toBe(routeMapColor("SIM35"));
    expect(routeMapColor("SIM1")).not.toBe(routeMapColor("SIM3"));
  });

  it("assigns distinct colors across families", () => {
    const families = [...new Set(SAMPLE_SIM_ROUTES.map(routeLegendGroup))];
    const colors = families.map((f) =>
      routeFamilyColor(SAMPLE_SIM_ROUTES.find((r) => routeLegendGroup(r) === f)!),
    );
    expect(new Set(colors).size).toBe(families.length);
  });

  it("picks readable chip text on route colors", () => {
    for (const route of SAMPLE_SIM_ROUTES) {
      const bg = routeMapColor(route);
      const fg = routeChipTextColor(bg);
      expect(fg === "#ffffff" || fg === "#111827").toBe(true);
    }
  });

  it("meets WCAG AA contrast (4.5:1) for pill text on family colors", () => {
    const parseHex = (hex: string): [number, number, number] => {
      const n = parseInt(hex.slice(1), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    };
    for (const bgHex of Object.values(ROUTE_FAMILY_COLORS)) {
      const bg = parseHex(bgHex);
      const fg = parseHex(routeChipTextColor(bgHex));
      expect(contrastRatio(bg, fg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("groups and orders legend routes", () => {
    const groups = groupRoutesForLegend(SAMPLE_SIM_ROUTES);
    expect(groups.some((g) => g.label === "SIM 3 express")).toBe(true);
    expect(groups.flatMap((g) => g.routes)).toHaveLength(SAMPLE_SIM_ROUTES.length);
    expect(legendRouteOrder(SAMPLE_SIM_ROUTES)).toEqual([
      "SIM1",
      "SIM1C",
      "SIM3",
      "SIM3C",
      "SIM31",
      "SIM22",
      "SIM30",
    ]);
  });
});