import { describe, expect, it } from "vitest";
import { SERVICE_WINDOW_MINUTES } from "../config/service-window";
import { activeRoutesSoonForTravelFilter } from "../src/gtfs/timetable-active-travel";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import { gtfsTimetable } from "../src/gtfs/timetable-data";

describe("SERVICE_WINDOW_MINUTES", () => {
  it("is 60 and used by active routes handler defaults", () => {
    expect(SERVICE_WINDOW_MINUTES).toBe(60);
    const now = new Date("2026-12-09T17:00:00Z");
    const routes = activeRoutesSoonForTravelFilter(
      gtfsTimetable,
      {
        stops: gtfsSchedule.stops,
        routeDirectionStops: gtfsSchedule.routeDirectionStops,
        routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns,
      },
      "all",
      now,
    );
    expect(routes.length).toBeGreaterThan(0);
  });
});