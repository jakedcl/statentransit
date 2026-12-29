import { describe, expect, it } from "vitest";
import { formatNominatimLabel } from "../src/mta/reverse-geocode";

describe("formatNominatimLabel", () => {
  it("combines neighbourhood and borough", () => {
    expect(
      formatNominatimLabel({
        address: { neighbourhood: "St. George", borough: "Staten Island" },
      }),
    ).toBe("St. George, Staten Island");
  });

  it("returns null when address is empty", () => {
    expect(formatNominatimLabel({})).toBeNull();
  });

  it("prefers a street over a community board label", () => {
    expect(
      formatNominatimLabel({
        address: {
          city_district: "Manhattan Community Board 5",
          road: "West 34th Street",
          borough: "Manhattan",
        },
      }),
    ).toBe("West 34th Street, Manhattan");
  });
});