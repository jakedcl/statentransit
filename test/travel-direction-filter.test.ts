import { describe, expect, it } from "vitest";
import {
  classifyArrivalTravelDirection,
  commuteDirectionForTravelFilter,
  gtfsDirectionIdForTravelFilter,
  matchesTravelDirectionFilter,
  travelDirectionFilterActive,
} from "../config/travel-direction-filter.ts";
import { gtfsSchedule } from "../src/gtfs/schedule-data.ts";
import { isInRouteScope } from "../config/scope.ts";

const source = {
  stops: gtfsSchedule.stops,
  routeDirectionStops: gtfsSchedule.routeDirectionStops,
  routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns,
};

describe("travel direction filter", () => {
  it("knows when the direction filter is narrowing the map", () => {
    expect(travelDirectionFilterActive("all")).toBe(false);
    expect(travelDirectionFilterActive("to_staten_island")).toBe(true);
  });

  it("maps UI filters to semantic travel axis", () => {
    expect(gtfsDirectionIdForTravelFilter("all")).toBeNull();
    expect(gtfsDirectionIdForTravelFilter("to_manhattan")).toBe(0);
    expect(gtfsDirectionIdForTravelFilter("to_staten_island")).toBe(1);
    expect(commuteDirectionForTravelFilter("to_manhattan")).toBe("to_city");
  });

  it("matches vehicle directions on the semantic axis", () => {
    expect(matchesTravelDirectionFilter(0, "to_manhattan")).toBe(true);
    expect(matchesTravelDirectionFilter(1, "to_manhattan")).toBe(false);
    expect(matchesTravelDirectionFilter(null, "to_staten_island")).toBe(true);
  });

  it("classifies arrivals from terminals and headsigns", () => {
    const viaHeadsign = classifyArrivalTravelDirection(
      { routeShortName: "SIM33", destinationName: "MIDTOWN VIA 3 AV" },
      "200535",
      source,
      isInRouteScope,
    );
    expect(viaHeadsign).toBe(0);
    expect(
      classifyArrivalTravelDirection(
        { routeShortName: "SIM34", destinationName: "Unknown" },
        "203165",
        source,
        isInRouteScope,
      ),
    ).toBe(1);
  });
});