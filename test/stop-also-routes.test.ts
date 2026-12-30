import { describe, expect, it } from "vitest";
import { alsoDropOffRoutesAtStop, alsoRoutesAtStop } from "../config/stop-also-routes.ts";
import { gtfsSchedule } from "../src/gtfs/schedule-data.ts";

describe("alsoRoutesAtStop", () => {
  it("lists boardable lines at 200400 toward Manhattan that have no live bus", () => {
    const present = new Set(["SIM1C"]);
    const routes = alsoRoutesAtStop("200400", "to_manhattan", gtfsSchedule, present);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes).not.toContain("SIM1C");
    expect(routes).toEqual(expect.arrayContaining(["SIM4"]));
  });

  it("returns nothing when every boardable line is already live", () => {
    const all = alsoRoutesAtStop("200400", "all", gtfsSchedule, new Set());
    const routes = alsoRoutesAtStop("200400", "all", gtfsSchedule, new Set(all));
    expect(routes).toEqual([]);
  });

  it("lists lines that drop off at 200586 toward Staten Island", () => {
    const routes = alsoDropOffRoutesAtStop("200586", "to_staten_island", gtfsSchedule, new Set());
    expect(routes).toEqual(expect.arrayContaining(["SIM3", "SIM3C"]));
  });
});