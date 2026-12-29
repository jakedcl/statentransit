import { afterEach, describe, expect, it, vi } from "vitest";
import { searchPlaces, searchPlacesLoosely } from "../src/mta/places";
import { mergeTripSuggestions } from "../client/lib/trip-suggestions";
import { suggestionDetail, suggestionDisplayLabel } from "../client/lib/plan-labels";
import {
  MANHATTAN_GEOCODE_FOCUS,
  geocodeFocusForPlanner,
} from "../config/planner-suggestions";

const ON_ISLAND = { lat: 40.6135, lon: -74.1215 };
const IN_MANHATTAN = { lat: 40.7527, lon: -73.9772 };

describe("searchPlaces", () => {
  it.each([
    ["macys", "Macy's, Manhattan"],
    ["Macy’s 34", "Macy's, Manhattan"],
    ["goldman sachs", "Goldman Sachs Tower, Manhattan"],
    ["trader joes", "Trader Joe's, Manhattan"],
  ])("finds %s", (query, label) => {
    expect(searchPlaces(query, MANHATTAN_GEOCODE_FOCUS)[0]?.label).toBe(label);
  });

  it("only matches the start of words, and needs three letters", () => {
    expect(searchPlaces("acys")).toEqual([]);
    expect(searchPlaces("ma")).toEqual([]);
  });

  it("falls back to the store name, but never to part of an address", () => {
    expect(searchPlaces("trader joes union square")).toEqual([]);
    expect(searchPlacesLoosely("trader joes union square")[0]?.label).toContain("Trader Joe's");
    expect(searchPlacesLoosely("350 5th avenue zzz")).toEqual([]);
  });
});

describe("places in trip suggestions", () => {
  const suggest = (query: string, origin: { lat: number; lon: number }) => {
    const context = { field: "end" as const, origin };
    return mergeTripSuggestions(
      query, [], searchPlaces(query, geocodeFocusForPlanner(context)), 6, context,
    );
  };

  it("lists each branch of a store with its address", () => {
    const branches = suggest("trader joes", ON_ISLAND);
    expect(branches.length).toBeGreaterThan(2);
    expect(new Set(branches.map(suggestionDetail)).size).toBe(branches.length);
  });

  it("puts the branch across the water first", () => {
    expect(suggestionDisplayLabel(suggest("costco", ON_ISLAND)[0]!)).toBe("Costco, Manhattan");
    expect(suggestionDisplayLabel(suggest("costco", IN_MANHATTAN)[0]!)).toBe("Costco, Staten Island");
  });
});

describe("GET /api/geocode", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("still answers with places when the address search is down", async () => {
    vi.stubGlobal("caches", {
      default: { match: async () => undefined, put: async () => undefined },
    });
    vi.stubGlobal("fetch", async () => new Response("down", { status: 503 }));
    const { default: app } = await import("../src/index");
    const res = await app.fetch(
      new Request("https://statentransit.dcldev.com/api/geocode?q=macys"),
      {} as never,
      { waitUntil() {}, passThroughOnException() {} } as never,
    );
    const body = (await res.json()) as { results: { label: string }[] };
    expect(body.results[0]?.label).toContain("Macy's");
  });
});
