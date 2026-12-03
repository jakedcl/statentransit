import { describe, expect, it } from "vitest";
import { locatedStartLabel, shortPlaceLabel } from "../client/lib/plan-labels";
import { mergeTripSuggestions } from "../client/lib/trip-suggestions";

describe("shortPlaceLabel", () => {
  it("drops state and country", () => {
    expect(shortPlaceLabel("33 SAWYER AVENUE, Staten Island, NY, USA")).toBe(
      "33 Sawyer Avenue, Staten Island",
    );
  });

  it("keeps neighborhood without county", () => {
    expect(shortPlaceLabel("Saint George, Staten Island")).toBe(
      "St George, Staten Island",
    );
  });

  it.each([
    ["Flatiron District, New York County", "Flatiron"],
    ["St. George, Richmond County, NY 10301", "St George"],
    ["Williamsburg, Kings County, 11211-1234, USA", "Williamsburg"],
    ["THEATER DISTRICT, Manhattan, NY", "Theater, Manhattan"],
    ["Financial District, Manhattan", "Financial District, Manhattan"],
    ["221 Broadway, Civic Center, New York County, USA", "221 Broadway, Civic Center"],
    ["BAY ST, Staten Island, 10301", "Bay St, Staten Island"],
    [
      "College Of Staten Island & Victory Boulevard, Loop Road, Staten Island, Richmond County, New York, 10314",
      "College of Staten Island & Victory Boulevard, Staten Island",
    ],
    ["", ""],
  ])("shortens %s to %s", (raw, label) => {
    expect(shortPlaceLabel(raw)).toBe(label);
  });
});

describe("locatedStartLabel", () => {
  it.each([
    ["Flatiron, Manhattan", "Flatiron"],
    ["Saint George, Staten Island", "St George"],
    ["Staten Island", "Staten Island"],
  ])("shows %s as %s in From", (raw, label) => {
    expect(locatedStartLabel(raw)).toBe(label);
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
