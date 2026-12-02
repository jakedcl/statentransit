import { describe, expect, it } from "vitest";
import { shortPlaceLabel } from "../client/lib/plan-labels";
import { mergeTripSuggestions } from "../client/lib/trip-suggestions";

describe("shortPlaceLabel", () => {
  it("drops state and country", () => {
    expect(shortPlaceLabel("33 SAWYER AVENUE, Staten Island, NY, USA")).toBe(
      "33 Sawyer Avenue, Staten Island",
    );
  });

  it("keeps neighborhood without county", () => {
    expect(shortPlaceLabel("Saint George, Staten Island")).toBe(
      "Saint George, Staten Island",
    );
  });
});

describe("mergeTripSuggestions coord dedupe", () => {
  it("dedupes addresses at same coordinates", () => {
    const merged = mergeTripSuggestions(
      "sawyer",
      [{ stopId: "1", name: "Near Sawyer", lat: 40.63367, lon: -74.1156 }],
      [
        {
          label: "33 SAWYER AVE, Staten Island, NY",
          lat: 40.63367,
          lon: -74.1156,
          source: "geosearch",
        },
        {
          label: "33 SAWYER AVENUE, STATEN ISLAND, NY, USA",
          lat: 40.63367,
          lon: -74.1156,
          source: "geosearch",
        },
      ],
    );
    expect(merged).toHaveLength(1);
  });
});