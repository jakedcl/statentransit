import { describe, expect, it } from "vitest";
import { computeActiveRoutes } from "../client/lib/active-routes.ts";
import { filterNetworkVehicles } from "../client/lib/map-travel-direction.ts";
import { activeRoutesSoonForTravelFilter, activeServiceForTravelFilter } from "../src/gtfs/timetable-active-travel.ts";
import { gtfsSchedule } from "../src/gtfs/schedule-data.ts";
import { gtfsTimetable } from "../src/gtfs/timetable-data.ts";

const geoSource = {
  stops: gtfsSchedule.stops,
  routeDirectionStops: gtfsSchedule.routeDirectionStops,
  routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns,
};

describe("computeActiveRoutes with travel direction", () => {
  it("keeps union behavior when filter is all", () => {
    const set = computeActiveRoutes(
      [{ route: "SIM1", directionId: 1 }],
      ["SIM34"],
      "all",
      geoSource,
    )!;
    expect([...set].sort()).toEqual(["SIM1", "SIM34"]);
  });

  it("drops Staten Island–bound live buses when filtering to Manhattan", () => {
    const set = computeActiveRoutes(
      [
        { route: "SIM34", directionId: 1 },
        { route: "SIM34", directionId: 0 },
      ],
      [],
      "to_manhattan",
      geoSource,
    )!;
    expect([...set]).toEqual(["SIM34"]);
  });

  it.each(["to_manhattan", "to_staten_island"] as const)(
    "lights the line of a bus with no known direction in %s, since the map draws that bus",
    (filter) => {
      const bus = { route: "SIM26", directionId: null };
      expect(filterNetworkVehicles([bus], filter, geoSource)).toEqual([bus]);
      expect([...computeActiveRoutes([bus], [], filter, geoSource)!]).toEqual(["SIM26"]);
    },
  );

  it("leaves a line grey when its only bus goes the other way", () => {
    const set = computeActiveRoutes(
      [{ route: "SIM26", directionId: 0 }],
      [],
      "to_staten_island",
      geoSource,
    )!;
    expect([...set]).toEqual([]);
  });

  it("uses schedule routes already scoped to the filter", () => {
    const set = computeActiveRoutes(
      null,
      ["SIM3C"],
      "to_staten_island",
      geoSource,
    )!;
    expect([...set]).toEqual(["SIM3C"]);
  });
});

describe("activeRoutesSoonForTravelFilter", () => {
  const morning = new Date("2026-12-09T12:00:00Z");

  it("matches all-direction count at peak when filter is all", () => {
    const all = activeRoutesSoonForTravelFilter(
      gtfsTimetable,
      geoSource,
      "all",
      morning,
    );
    const again = activeRoutesSoonForTravelFilter(
      gtfsTimetable,
      geoSource,
      "to_manhattan",
      morning,
    );
    expect(all.length).toBeGreaterThan(0);
    expect(again.length).toBeLessThanOrEqual(all.length);
  });

  it("keeps the two raw shape directions alongside the combined service list", () => {
    const { routes, byDirection } = activeServiceForTravelFilter(gtfsTimetable, geoSource, "all", morning);
    expect([...new Set(byDirection.flat())].sort()).toEqual(routes);
    expect(byDirection[0].sort()).not.toEqual(byDirection[1].sort());
    for (const direction of byDirection) expect(new Set(direction).size).toBe(direction.length);
  });

  it("returns different route sets for Manhattan vs Staten Island", () => {
    const toCity = activeRoutesSoonForTravelFilter(
      gtfsTimetable,
      geoSource,
      "to_manhattan",
      morning,
    );
    const toSi = activeRoutesSoonForTravelFilter(
      gtfsTimetable,
      geoSource,
      "to_staten_island",
      morning,
    );
    expect(toCity.sort().join(",")).not.toBe(toSi.sort().join(","));
  });
});