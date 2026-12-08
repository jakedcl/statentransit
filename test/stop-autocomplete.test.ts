import { describe, expect, it } from "vitest";
import { autocompleteStops } from "../config/stop-autocomplete";

describe("autocompleteStops", () => {
  it("matches all tokens in the stop name", () => {
    const stops = {
      x: { name: "Broadway / E 33 St", lat: 1, lon: 2 },
      y: { name: "E 23 St / Broadway", lat: 3, lon: 4 },
    };
    expect(autocompleteStops(stops, "33 s").map((h) => h.stopId)).toEqual([
      "x",
    ]);
  });

  it("matches stop names offline", () => {
    const stops = {
      "200535": { name: "Victory Blvd / Mountainview Ave", lat: 1, lon: 2 },
      "404942": { name: "E 23 St / Broadway", lat: 3, lon: 4 },
    };
    const hits = autocompleteStops(stops, "broadway");
    expect(hits.map((h) => h.stopId)).toContain("404942");
  });
});
describe("autocompleteStops ranking", () => {
  const stops = {
    "100": { name: "MAPLE PKWY / WALLOON ST", lat: 0, lon: 0 },
    "200": { name: "WATER ST / WALL ST", lat: 0, lon: 0 },
    "300": { name: "WALL ST / BROAD ST", lat: 0, lon: 0 },
    "200535": { name: "VICTORY BLVD / MOUNTAINVIEW AV", lat: 0, lon: 0 },
  };
  it("puts names that start with the query first, even past the result limit", () => {
    const rows = autocompleteStops(stops, "wall", 2);
    expect(rows[0].stopId).toBe("300");
  });
  it("finds a stop by its number", () => {
    expect(autocompleteStops(stops, "200535")[0].stopId).toBe("200535");
  });
});
