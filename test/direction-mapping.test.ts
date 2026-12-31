import { describe, expect, it } from "vitest";
import { isOnStatenIsland } from "../config/borough";
import {
  GTFS_DIRECTION_ID,
  MANHATTAN_ROUTE_STOPS,
  buildFromCityStopFavorites,
  defaultCommuteDirection,
  stopFavoritesForDirection,
} from "../config/favorites";
import { gtfsSchedule } from "../src/gtfs/schedule-data";

describe("GTFS direction mapping", () => {
  it("maps commute legs to GTFS direction_id", () => {
    expect(GTFS_DIRECTION_ID.to_city).toBe(0);
    expect(GTFS_DIRECTION_ID.from_city).toBe(1);
  });

  it("defaults to Manhattan before 1 PM New York", () => {
    const morning = new Date("2025-03-03T15:30:00Z");
    expect(defaultCommuteDirection(morning)).toBe("to_city");
    const afternoon = new Date("2025-03-03T20:00:00Z");
    expect(defaultCommuteDirection(afternoon)).toBe("from_city");
  });

  it("lists Manhattan pickup defaults for every shortcut route", () => {
    for (const route of Object.keys(MANHATTAN_ROUTE_STOPS)) {
      expect(MANHATTAN_ROUTE_STOPS[route as keyof typeof MANHATTAN_ROUTE_STOPS].stopId).toMatch(
        /^\d+$/,
      );
    }
  });

  it("uses configured Manhattan pickup stops outside Staten Island", () => {
    for (const route of Object.keys(MANHATTAN_ROUTE_STOPS)) {
      const id = MANHATTAN_ROUTE_STOPS[route as keyof typeof MANHATTAN_ROUTE_STOPS].stopId;
      const stop = gtfsSchedule.stops?.[id];
      expect(stop).toBeTruthy();
      expect(isOnStatenIsland(stop!.lat, stop!.lon)).toBe(false);
    }
  });

  it("builds from-city stop cards distinct from SI defaults", () => {
    const fromCity = buildFromCityStopFavorites();
    expect(fromCity.some((s) => s.stopId === "200535")).toBe(false);
    expect(fromCity.some((s) => s.subtitle.includes("Staten Island"))).toBe(
      true,
    );
    expect(stopFavoritesForDirection("to_city")).toHaveLength(2);
    expect(stopFavoritesForDirection("from_city").length).toBeGreaterThan(2);
  });
});