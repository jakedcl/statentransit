import { describe, expect, it } from "vitest";
import {
  classifyArrivalSemanticDirection,
  nearbyStopDirectionLabel,
  semanticDirectionForRouteGtfs,
} from "../config/route-travel-semantic.ts";
import { arrivalMatchesTravelFilter } from "../config/travel-direction-filter.ts";
import { gtfsSchedule } from "../src/gtfs/schedule-data.ts";
import { isInRouteScope } from "../config/scope.ts";

const source = {
  stops: gtfsSchedule.stops,
  routeDirectionStops: gtfsSchedule.routeDirectionStops,
  routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns,
};

describe("route travel semantic direction", () => {
  it("maps SIM34 and SIM3C terminals onto Manhattan vs Staten Island", () => {
    expect(semanticDirectionForRouteGtfs(source, "SIM34", 0)).toBe(0);
    expect(semanticDirectionForRouteGtfs(source, "SIM34", 1)).toBe(1);
    expect(semanticDirectionForRouteGtfs(source, "SIM3C", 0)).toBe(0);
    expect(semanticDirectionForRouteGtfs(source, "SIM3C", 1)).toBe(1);
  });

  it("uses trip terminal when GTFS direction_id is flipped on a synthetic route", () => {
    const flipped = {
      stops: {
        si: { name: "SI END", lat: 40.6, lon: -74.12 },
        city: { name: "CITY END", lat: 40.75, lon: -73.98 },
        mid: { name: "MID", lat: 40.64, lon: -74.08 },
      },
      routeDirectionStops: {
        SIMFLIP: { "0": ["mid"], "1": ["mid"] },
      },
      routeDirectionPatterns: {
        SIMFLIP: {
          "0": [{ patternId: "a", stopIds: ["mid", "si"] }],
          "1": [{ patternId: "b", stopIds: ["mid", "city"] }],
        },
      },
    };
    expect(semanticDirectionForRouteGtfs(flipped, "SIMFLIP", 0)).toBe(1);
    expect(semanticDirectionForRouteGtfs(flipped, "SIMFLIP", 1)).toBe(0);
  });

  it("labels Watchogue / Smith Ct as Staten Island when only SI-bound SIM34 serves it", () => {
    expect(
      nearbyStopDirectionLabel("203165", "all", source, isInRouteScope, "To Manhattan"),
    ).toBe("To Staten Island");
  });

  it("classifies SIM34 Mariners Harbor at Watchogue using schedule, not a wrong feed direction_id", () => {
    const dir = classifyArrivalSemanticDirection(
      {
        routeShortName: "SIM34",
        destinationName: "MARINERS HARBOR VIA WATCHOGUE RD",
        directionId: 0,
      },
      "203165",
      source,
      isInRouteScope,
    );
    expect(dir).toBe(1);
    expect(
      arrivalMatchesTravelFilter(
        {
          routeShortName: "SIM34",
          destinationName: "MARINERS HARBOR VIA WATCHOGUE RD",
          directionId: 0,
        },
        "203165",
        "to_manhattan",
        source,
        isInRouteScope,
      ),
    ).toBe(false);
    expect(
      arrivalMatchesTravelFilter(
        {
          routeShortName: "SIM34",
          destinationName: "MARINERS HARBOR VIA WATCHOGUE RD",
          directionId: 0,
        },
        "203165",
        "to_staten_island",
        source,
        isInRouteScope,
      ),
    ).toBe(true);
  });
});