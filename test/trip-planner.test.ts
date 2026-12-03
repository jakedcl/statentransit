import { describe, expect, it } from "vitest";
import { isOnStatenIsland } from "../config/borough";
import { MANHATTAN_ROUTE_STOPS } from "../config/favorites";
import {
  findTripPlanCandidates,
  relaxDestWalkIfNeeded,
  milesToMeters,
  pickBoardStopsForMonitoring,
  rankTripCandidates,
  TRIP_ORIGIN_WALK_MAX_MILES,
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
    const maxOrigin = milesToMeters(TRIP_ORIGIN_WALK_MAX_MILES) + 1;
    for (const row of hits) {
      expect(row.walkToMeters).toBeLessThanOrEqual(maxOrigin);
      expect(row.alightIndex).toBeGreaterThan(row.boardIndex);
      expect(row.stopCount).toBe(row.alightIndex - row.boardIndex);
    }
  });

  it("drops a 63-minute walk even with an expanded origin radius", () => {
    const bundle = {
      stops: {
        a: { name: "A", lat: 40, lon: -74 },
        b: { name: "B", lat: 40.2, lon: -74 },
      },
      routeDirectionPatterns: { SIM3: { 0: [{ patternId: "test", stopIds: ["a", "b"] }] } },
    };
    const options = { maxOriginWalkMeters: 6_000 };
    expect(findTripPlanCandidates(bundle, 40, -74, 40.2, -74, options)).toHaveLength(1);
    expect(findTripPlanCandidates(bundle, 39.967, -74, 40.2, -74, options)).toEqual([]);
  });

  it("applies the combined walking cap after relaxing the destination radius", () => {
    const bundle = {
      stops: {
        a: { name: "A", lat: 40, lon: -74 },
        b: { name: "B", lat: 40.2, lon: -74 },
      },
      routeDirectionPatterns: { SIM3: { 0: [{ patternId: "test", stopIds: ["a", "b"] }] } },
    };
    const options = { maxOriginWalkMeters: 1_500 };
    const accepted = relaxDestWalkIfNeeded(bundle, 39.993, -74, 40.206, -74, options);
    expect(accepted.map((row) => [row.walkToMinutes, row.walkFromMinutes])).toEqual([[14, 13]]);
    expect(relaxDestWalkIfNeeded(bundle, 39.991, -74, 40.206, -74, options)).toEqual([]);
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
  it("penalizes longer walks when the unweighted totals are tied", () => {
    const wait = new Map<string, number | null>([["far", 1], ["near", 8]]);
    const ranked = rankTripCandidates(
      [
        {
          routeShortName: "SIM3",
          directionId: 1,
          patternId: "a",
          boardStopId: "far",
          boardStopName: "Far",
          boardIndex: 0,
          alightStopId: "x",
          alightStopName: "X",
          alightIndex: 4,
          stopCount: 4,
          walkToMeters: 100,
          walkFromMeters: 800,
          walkToMinutes: 3,
          walkFromMinutes: 12,
          rideMinutesEstimate: 10,
          pathStopIds: [],
        },
        {
          routeShortName: "SIM3C",
          directionId: 1,
          patternId: "b",
          boardStopId: "near",
          boardStopName: "Near",
          boardIndex: 0,
          alightStopId: "y",
          alightStopName: "Y",
          alightIndex: 4,
          stopCount: 4,
          walkToMeters: 200,
          walkFromMeters: 200,
          walkToMinutes: 4,
          walkFromMinutes: 4,
          rideMinutesEstimate: 10,
          pathStopIds: [],
        },
      ],
      (row) => wait.get(row.boardStopId) ?? null,
    );
    expect(ranked[0].boardStopId).toBe("near");
  });

  it("prefers lower wait when destination walks match", () => {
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
      stopCount: 5,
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
        { ...base, boardStopId: "c", routeShortName: "SIM3C", walkFromMeters: 100 },
      ],
      (row) => wait.get(row.boardStopId) ?? null,
    );
    expect(ranked[0].boardStopId).toBe("c");
    expect(rankTripCandidates([{ ...base, rideMinutesEstimate: 5 }, { ...base, boardStopId: "c" }],
      (row) => wait.get(row.boardStopId) ?? null,
    )[0].boardStopId).toBe("a");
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