import { describe, expect, it } from "vitest";
import {
  arrivalMatchesTravelFilter,
  classifyArrivalTravelDirection,
  commuteDirectionForTravelFilter,
  gtfsDirectionIdForTravelFilter,
  matchesTravelDirectionFilter,
} from "../config/travel-direction-filter";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import { isInRouteScope } from "../config/scope";

describe("travel direction filter", () => {
  it("maps UI filters to GTFS direction_id", () => {
    expect(gtfsDirectionIdForTravelFilter("all")).toBeNull();
    expect(gtfsDirectionIdForTravelFilter("to_manhattan")).toBe(0);
    expect(gtfsDirectionIdForTravelFilter("to_staten_island")).toBe(1);
    expect(commuteDirectionForTravelFilter("to_manhattan")).toBe("to_city");
  });

  it("matches vehicle directions", () => {
    expect(matchesTravelDirectionFilter(0, "to_manhattan")).toBe(true);
    expect(matchesTravelDirectionFilter(1, "to_manhattan")).toBe(false);
    expect(matchesTravelDirectionFilter(null, "to_staten_island")).toBe(true);
  });

  it("classifies arrivals from GTFS stop lists and headsigns", () => {
    const stops = gtfsSchedule.routeDirectionStops ?? {};
    const viaHeadsign = classifyArrivalTravelDirection(
      { routeShortName: "SIM33", destinationName: "MIDTOWN VIA 3 AV" },
      "200535",
      stops,
      isInRouteScope,
    );
    expect(viaHeadsign).toBe(0);
    const table = {
      SIM33: { "0": ["200535"], "1": ["203165"] },
    };
    expect(
      classifyArrivalTravelDirection(
        { routeShortName: "SIM33", destinationName: "Unknown" },
        "203165",
        table,
        isInRouteScope,
      ),
    ).toBe(1);
    expect(
      arrivalMatchesTravelFilter(
        { routeShortName: "SIM33", destinationName: "Unknown" },
        "203165",
        "to_manhattan",
        table,
        isInRouteScope,
      ),
    ).toBe(false);
  });
});