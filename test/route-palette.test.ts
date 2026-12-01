import { describe, expect, it } from "vitest";
import { routeChipTextColor, routeMapColor, groupRoutesForLegend } from "../config/route-palette";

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
  it("assigns distinct colors for sample network routes", () => {
    const colors = SAMPLE_SIM_ROUTES.map((r) => routeMapColor(r));
    const unique = new Set(colors);
    expect(unique.size).toBe(colors.length);
  });

  it("picks readable chip text on route colors", () => {
    for (const route of SAMPLE_SIM_ROUTES) {
      const bg = routeMapColor(route);
      const fg = routeChipTextColor(bg);
      expect(fg === "#ffffff" || fg === "#111827").toBe(true);
    }
  });

  it("groups legend corridors", () => {
    const groups = groupRoutesForLegend(SAMPLE_SIM_ROUTES);
    expect(groups.some((g) => g.label === "SIM 3 express")).toBe(true);
    expect(groups.flatMap((g) => g.routes)).toHaveLength(SAMPLE_SIM_ROUTES.length);
  });
});