import { describe, expect, it } from "vitest";
import { autocompleteStops } from "../config/stop-autocomplete";

describe("autocompleteStops", () => {
  it("matches stop names offline", () => {
    const stops = {
      "200535": { name: "Victory Blvd / Mountainview Ave", lat: 1, lon: 2 },
      "404942": { name: "E 23 St / Broadway", lat: 3, lon: 4 },
    };
    const hits = autocompleteStops(stops, "broadway");
    expect(hits.map((h) => h.stopId)).toContain("404942");
  });
});