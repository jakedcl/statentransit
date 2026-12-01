import { describe, expect, it } from "vitest";
import { NETWORK_MAP_ROUTE_SHORT_NAMES } from "../config/network-map";
import { routeChipTextColor, routeMapColor } from "../config/route-palette";

describe("routeMapColor", () => {
  it("assigns distinct hex colors for network routes", () => {
    const colors = NETWORK_MAP_ROUTE_SHORT_NAMES.map((r) => routeMapColor(r));
  const unique = new Set(colors);
    expect(unique.size).toBe(colors.length);
    for (const c of colors) {
      expect(c).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("picks readable chip text on route colors", () => {
    for (const route of NETWORK_MAP_ROUTE_SHORT_NAMES) {
      const bg = routeMapColor(route);
      const fg = routeChipTextColor(bg);
      expect(fg === "#ffffff" || fg === "#111827").toBe(true);
    }
  });
});