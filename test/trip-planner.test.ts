import { describe, expect, it } from "vitest";
import { isOnStatenIsland } from "../config/borough";
import { MANHATTAN_ROUTE_STOPS } from "../config/favorites";
import { HALF_MILE_METERS } from "../config/geo";
import {
  findTripPlanCandidates,
  pickBoardStopsForMonitoring,
  rankTripCandidates,
} from "../config/trip-planner";
import { gtfsSchedule } from "../src/gtfs/schedule-data";

const SI_HOME = { lat: 40.6149, lon: -74.1345 };
const MANHATTAN = { lat: 40.741, lon: -73.989 };

describe("findTripPlanCandidates", () => {
  it("finds a city-to-island pair when service is open both directions", () => {
    const running = new Map<string, Set<number>>(
      ["SIM3", "SIM3C", "SIM31", "SIM33", "SIM33C", "SIM34", "SIM35"].map((r) => [
        r,
        new Set([0, 1]),
      ]),
    );
    const hits = findTripPlanCandidates(
      gtfsSchedule,
      MANHATTAN.lat,
      MANHATTAN.lon,
      SI_HOME.lat,
      SI_HOME.lon,
      { runningByDirection: running },
    );
    expect(hits.length).toBeGreaterThan(0);
    for (const row of hits) {
      expect(row.walkToMeters).toBeLessThanOrEqual(HALF_MILE_METERS + 1);
      expect(row.walkFromMeters).toBeLessThanOrEqual(HALF_MILE_METERS + 1);
      expect(row.alightIndex).toBeGreaterThan(row.boardIndex);
    }
  });

  it("respects half-mile walk radius", () => {
    const running = new Map([["SIM3", new Set([0, 1])]]);
    const hits = findTripPlanCandidates(
      gtfsSchedule,
      40.9,
      -74.0,
      40.2,
      -74.2,
      { runningByDirection: running, routes: ["SIM3"] },
    );
    expect(hits).toEqual([]);
  });
});

describe("rankTripCandidates", () => {
  it("prefers lower wait when walks are similar", () => {
    const base = {
      routeShortName: "SIM3",
      directionId: 1 as const,
      patternId: "x",
      boardStopId: "a",
      boardStopName: "A",
      boardIndex: 0,
      alightStopId: "b",
      alightStopName: "B",
      alightIndex: 5,
      walkToMeters: 100,
      walkFromMeters: 100,
      walkToMinutes: 3,
      walkFromMinutes: 3,
      rideMinutesEstimate: 20,
      pathStopIds: ["a", "b"],
    };
    const wait = new Map<string, number | null>([
      ["a", 12],
      ["c", 3],
    ]);
    const ranked = rankTripCandidates(
      [
        base,
        { ...base, boardStopId: "c", routeShortName: "SIM3C" },
      ],
      wait,
    );
    expect(ranked[0].boardStopId).toBe("c");
  });
});

describe("pickBoardStopsForMonitoring", () => {
  it("dedupes board stops to the SIRI budget", () => {
    const rows = [
      { boardStopId: "1" },
      { boardStopId: "1" },
      { boardStopId: "2" },
      { boardStopId: "3" },
    ] as Parameters<typeof pickBoardStopsForMonitoring>[0];
    expect(pickBoardStopsForMonitoring(rows, 2)).toEqual(["1", "2"]);
  });
});

describe("manhattan sim stops are off Staten Island bbox", () => {
  it("uses configured manhattan pickup stops outside SI", () => {
    for (const route of Object.keys(MANHATTAN_ROUTE_STOPS)) {
      const id = MANHATTAN_ROUTE_STOPS[route as keyof typeof MANHATTAN_ROUTE_STOPS].stopId;
      const stop = gtfsSchedule.stops?.[id];
      expect(stop).toBeTruthy();
      expect(isOnStatenIsland(stop!.lat, stop!.lon)).toBe(false);
    }
  });
});