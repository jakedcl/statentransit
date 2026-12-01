import { describe, expect, it } from "vitest";
import {
  mergeTripSuggestions,
  suggestionPrimaryLabel,
} from "../client/lib/trip-suggestions";

describe("mergeTripSuggestions", () => {
  it("does not treat geosearch source as stop rows", () => {
    const merged = mergeTripSuggestions(
      "33 sawyer",
      [{ stopId: "1", name: "Test Stop", lat: 1, lon: 2 }],
      [
        {
          label: "33 SAWYER AVE, Staten Island, NY",
          lat: 40.6,
          lon: -74.1,
          source: "geosearch",
        },
      ],
    );
    expect(merged).toHaveLength(2);
    const address = merged.find((r) => r.kind === "address");
    expect(address && suggestionPrimaryLabel(address)).toContain("SAWYER");
    const stop = merged.find((r) => r.kind === "stop");
    expect(stop && suggestionPrimaryLabel(stop)).toBe("Test Stop");
  });

  it("caps at six and puts addresses first for address-like input", () => {
    const stops = Array.from({ length: 5 }, (_, i) => ({
      stopId: String(i),
      name: `Stop ${i}`,
      lat: i,
      lon: i,
    }));
    const addresses = [
      { label: "33 Main St", lat: 1, lon: 1, source: "geosearch" as const },
      { label: "330 Main St", lat: 2, lon: 2, source: "geosearch" as const },
    ];
    const merged = mergeTripSuggestions("33 main street", stops, addresses, 6);
    expect(merged.length).toBeLessThanOrEqual(6);
    expect(merged[0]?.kind).toBe("address");
  });
});