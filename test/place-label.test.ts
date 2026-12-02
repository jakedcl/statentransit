import { describe, expect, it } from "vitest";
import {
  boroughAreaName,
  formatNearMePlaceLabel,
  primaryStreetFromStopName,
  statenIslandNeighborhood,
} from "../config/place-label";

describe("boroughAreaName", () => {
  it("names Staten Island and Manhattan", () => {
    expect(boroughAreaName(40.615, -74.135)).toBe("Staten Island");
    expect(boroughAreaName(40.75, -73.98)).toBe("Manhattan");
  });
});

describe("formatNearMePlaceLabel", () => {
  it("names Flatiron from Manhattan coords", () => {
    const label = formatNearMePlaceLabel({
      lat: 40.7396,
      lon: -73.9897,
    });
    expect(label).toContain("Flatiron");
  });

  it("uses St. George neighborhood near ferry", () => {
    const label = formatNearMePlaceLabel({
      lat: 40.643,
      lon: -74.075,
      nearestStopName: '"BAY ST/ST GEORGE FERRY TERMINAL"',
    });
    expect(label).toBe("St. George, Staten Island");
  });

  it("uses primary street plus borough off island", () => {
    const label = formatNearMePlaceLabel({
      lat: 40.805,
      lon: -73.948,
      nearestStopName: '"E 23 ST/BROADWAY"',
    });
    expect(label).toBe("E 23 St, Manhattan");
  });

  it("falls back to borough only without a stop", () => {
    expect(
      formatNearMePlaceLabel({ lat: 40.615, lon: -74.135 }),
    ).toContain("Staten Island");
  });
});

describe("primaryStreetFromStopName", () => {
  it("title-cases first cross street segment", () => {
    expect(primaryStreetFromStopName('"VICTORY BLVD/MOUNTAINVIEW AV"')).toBe(
      "Victory Blvd",
    );
  });
});

describe("statenIslandNeighborhood", () => {
  it("returns null outside SI", () => {
    expect(statenIslandNeighborhood(40.75, -73.99)).toBeNull();
  });
});