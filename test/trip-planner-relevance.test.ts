import { describe, expect, it } from "vitest";
import {
  dropDominatedCandidates,
  findTripPlanCandidates,
  milesToMeters,
  rankTripCandidates,
  relaxDestWalkIfNeeded,
  TRIP_DEST_WALK_MAX_MILES,
  type TripPlannerBundle,
} from "../config/trip-planner";

const GRAND_CENTRAL = { lat: 40.7527, lon: -73.9772 };
const ST_GEORGE = { lat: 40.6437, lon: -74.0735 };
const VICTORY = { lat: 40.6256, lon: -74.1139 };
const SAWYER = { lat: 40.617394, lon: -74.126424 };

const manhattanBoard: TripPlannerBundle = {
  stops: {
    gc: { name: "Grand Central area", lat: 40.7522, lon: -73.9772 },
    m23rd: { name: "Madison Av / E 23 St", lat: 40.7408, lon: -73.986 },
    si_far: { name: "Mid-Island express alight", lat: 40.58, lon: -74.16 },
    si_near: { name: "Victory Blvd / Cebra Av", lat: VICTORY.lat, lon: VICTORY.lon },
    st_george: { name: "Bay St / St George", lat: ST_GEORGE.lat, lon: ST_GEORGE.lon },
  },
  routeDirectionPatterns: {
    SIM10: {
      "1": [{ patternId: "sim10", stopIds: ["gc", "si_far"] }],
    },
    SIM3: {
      "1": [{ patternId: "sim3", stopIds: ["gc", "si_near", "st_george"] }],
    },
  },
  routes: { SIM10: {}, SIM3: {} },
};

const running = new Map<string, Set<number>>([
  ["SIM10", new Set([1])],
  ["SIM3", new Set([1])],
]);

describe("trip planner relevance", () => {
  it("does not suggest SIM10 when the only alight is far from the destination", () => {
    const hits = findTripPlanCandidates(
      manhattanBoard,
      GRAND_CENTRAL.lat,
      GRAND_CENTRAL.lon,
      ST_GEORGE.lat,
      ST_GEORGE.lon,
      {
        runningByDirection: running,
        maxDestWalkMeters: milesToMeters(TRIP_DEST_WALK_MAX_MILES),
      },
    );
    expect(hits.some((h) => h.routeShortName === "SIM10")).toBe(false);
    expect(hits.some((h) => h.routeShortName === "SIM3")).toBe(true);
    for (const row of hits) {
      expect(row.alightStopId).not.toBe("si_far");
    }
  });

  it("ranks the route with the shorter destination walk ahead of another", () => {
    const hits = relaxDestWalkIfNeeded(
      manhattanBoard,
      GRAND_CENTRAL.lat,
      GRAND_CENTRAL.lon,
      VICTORY.lat,
      VICTORY.lon,
      { runningByDirection: running },
    ).filter((h) => h.routeShortName === "SIM3" || h.routeShortName === "SIM10");
    const ranked = rankTripCandidates(
      dropDominatedCandidates(hits),
      new Map([["gc", 5]]),
    );
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].routeShortName).toBe("SIM3");
    expect(ranked[0].alightStopId).toBe("si_near");
  });

  it("picks the pattern alight nearest the destination after the board", () => {
    const multi: TripPlannerBundle = {
      stops: manhattanBoard.stops,
      routeDirectionPatterns: {
        SIM31: {
          "1": [
            {
              patternId: "p",
              stopIds: ["gc", "si_far", "si_near", "st_george"],
            },
          ],
        },
      },
      routes: { SIM31: {} },
    };
    const hits = findTripPlanCandidates(
      multi,
      GRAND_CENTRAL.lat,
      GRAND_CENTRAL.lon,
      VICTORY.lat + 0.0005,
      VICTORY.lon + 0.0005,
      { routes: ["SIM31"], runningByDirection: new Map([["SIM31", new Set([1])]]) },
    );
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].alightStopId).toBe("si_near");
    expect(hits[0].walkFromMeters).toBeLessThan(hits[0].walkToMeters * 3);
  });
});