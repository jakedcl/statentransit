import { describe, expect, it } from "vitest";
import {
  compareSimRouteShortNames,
  filterArrivalsToScope,
  isInRouteScope,
  sortSimRouteShortNames,
} from "../config/scope";

describe("route scope", () => {
  it("includes SIM routes only", () => {
    expect(isInRouteScope("SIM10")).toBe(true);
    expect(isInRouteScope("M23-SBS")).toBe(false);
    expect(isInRouteScope("S61")).toBe(false);
  });

  it("sorts SIM short names in natural numeric order", () => {
    const expected = [
      "SIM1",
      "SIM1C",
      "SIM2",
      "SIM3",
      "SIM3C",
      "SIM4",
      "SIM4C",
      "SIM4X",
      "SIM5",
      "SIM6",
      "SIM7",
      "SIM8",
      "SIM8X",
      "SIM9",
      "SIM10",
      "SIM11",
      "SIM15",
      "SIM22",
      "SIM23",
      "SIM24",
      "SIM25",
      "SIM26",
      "SIM30",
      "SIM31",
      "SIM32",
      "SIM33",
      "SIM33C",
      "SIM34",
      "SIM35",
    ];
    const scrambled = [
      "SIM35",
      "SIM3",
      "SIM31",
      "SIM33",
      "SIM33C",
      "SIM34",
      "SIM3C",
      "SIM8",
      "SIM8X",
      "SIM4X",
      "SIM4C",
      "SIM4",
    ];
    expect(sortSimRouteShortNames(scrambled)).toEqual([
      "SIM3",
      "SIM3C",
      "SIM4",
      "SIM4C",
      "SIM4X",
      "SIM8",
      "SIM8X",
      "SIM31",
      "SIM33",
      "SIM33C",
      "SIM34",
      "SIM35",
    ]);
    expect(sortSimRouteShortNames([...expected].reverse())).toEqual(expected);
    expect(compareSimRouteShortNames("SIM3", "SIM31")).toBeLessThan(0);
    expect(compareSimRouteShortNames("SIM4", "SIM4C")).toBeLessThan(0);
    expect(compareSimRouteShortNames("SIM4C", "SIM4X")).toBeLessThan(0);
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