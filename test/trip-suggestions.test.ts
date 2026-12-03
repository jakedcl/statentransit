import { describe, expect, it } from "vitest";
import { suggestionDisplayLabel } from "../client/lib/plan-labels";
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

  it("keeps one displayed college stop from the audit's two GTFS stops", () => {
    const name = "COLLEGE OF STATEN ISLAND/VICTORY BLVD";
    const merged = mergeTripSuggestions("College of Staten Island", [
      { stopId: "203368", name, lat: 40.608772, lon: -74.153263 },
      { stopId: "203369", name, lat: 40.608531, lon: -74.153186 },
    ], []);
    expect(merged.map(suggestionDisplayLabel)).toEqual([
      "College of Staten Island / Victory Blvd",
    ]);
  });

  it.each(["Victory Blvd", "Victory Blvd / Perry Av", "E 23 St", "6 Av"])(
    "prefers stops and drops a nearby address for %s",
    (query) => {
      const merged = mergeTripSuggestions(
        query,
        [{ stopId: "1", name: "Victory Blvd / Perry Av", lat: 40.6125, lon: -74.1298 }],
        [
          { label: "Victory Boulevard", lat: 40.61264, lon: -74.1298 },
          { label: "Perry Avenue", lat: 40.6128, lon: -74.1298 },
        ],
      );
      expect(merged.map(suggestionPrimaryLabel)).toEqual([
        "Victory Blvd / Perry Av",
        "Perry Avenue",
      ]);
    },
  );

  it("uses the same label across sources and caps distinct results at six", () => {
    const stops = Array.from({ length: 9 }, (_, i) => ({
      stopId: String(i), name: `Stop ${i}`, lat: 40.6 + i * 0.01, lon: -74.1,
    }));
    const address = { label: "STOP 0, Richmond County", lat: 40.5, lon: -74.2 };
    expect(mergeTripSuggestions("Stop", stops.slice(0, 1), [address])).toHaveLength(1);
    expect(mergeTripSuggestions("Stop", stops, [], 8)).toHaveLength(6);
  });
});
