import { describe, expect, it } from "vitest";
import { filterArrivalsToScope, isInRouteScope } from "../config/scope";

describe("route scope", () => {
  it("includes SIM routes only", () => {
    expect(isInRouteScope("SIM10")).toBe(true);
    expect(isInRouteScope("M23-SBS")).toBe(false);
    expect(isInRouteScope("S61")).toBe(false);
  });

  it("filters live arrivals", () => {
    const arrivals = [
      { routeShortName: "SIM3C", minutesAway: 3 },
      { routeShortName: "M23-SBS", minutesAway: 2 },
    ];
    expect(filterArrivalsToScope(arrivals).map((a) => a.routeShortName)).toEqual([
      "SIM3C",
    ]);
  });
});