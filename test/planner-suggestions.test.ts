import { describe, expect, it } from "vitest";
import {
  geocodeFocusForPlanner,
  plannerSuggestionSortScore,
} from "../config/planner-suggestions";
import { stopSuggestionTextRank } from "../config/stop-autocomplete";

const CASTLETON = { lat: 40.6135, lon: -74.1215 };

describe("geocodeFocusForPlanner", () => {
  it("biases Manhattan when the trip starts on Staten Island", () => {
    const focus = geocodeFocusForPlanner({
      field: "end",
      origin: CASTLETON,
    });
    expect(focus.lat).toBeGreaterThan(40.7);
    expect(focus.lon).toBeGreaterThan(-74.05);
  });

  it("keeps the Staten Island corridor focus for other searches", () => {
    const focus = geocodeFocusForPlanner({ field: "start" });
    expect(focus.lon).toBeLessThan(-74.05);
  });
});

describe("plannerSuggestionSortScore", () => {
  const siWall = {
    kind: "stop" as const,
    stopId: "100",
    name: "maple pkwy / walloon st",
    lat: 40.61,
    lon: -74.12,
  };
  const manhattanWall = {
    kind: "stop" as const,
    stopId: "200",
    name: "water st / wall st",
    lat: 40.707,
    lon: -74.01,
  };

  it("ranks Manhattan Wall St ahead of Staten Island look-alikes for SI origins", () => {
    const ctx = { field: "end" as const, origin: CASTLETON };
    const q = "wall st";
    const siScore = plannerSuggestionSortScore(
      siWall,
      q,
      (id, name, query, toks) => stopSuggestionTextRank(id, name, query, toks),
      ctx,
    );
    const mScore = plannerSuggestionSortScore(
      manhattanWall,
      q,
      (id, name, query, toks) => stopSuggestionTextRank(id, name, query, toks),
      ctx,
    );
    expect(mScore).toBeLessThan(siScore);
  });

  it("boosts Manhattan geosearch rows for Port Authority-style queries", () => {
    const ctx = { field: "end" as const, origin: CASTLETON };
    const manhattanVenue = {
      kind: "address" as const,
      label: "Port Authority Bus Terminal, Manhattan, NY",
      lat: 40.757,
      lon: -73.991,
      layer: "venue",
    };
    const siLot = {
      kind: "address" as const,
      label: "Port Authority Lot, Staten Island, NY",
      lat: 40.61,
      lon: -74.13,
    };
    expect(
      plannerSuggestionSortScore(manhattanVenue, "port authority", stopSuggestionTextRank, ctx),
    ).toBeLessThan(
      plannerSuggestionSortScore(siLot, "port authority", stopSuggestionTextRank, ctx),
    );
  });
});