import { describe, expect, it } from "vitest";
import {
  ARRIVALS_NEAR_MILES,
  arrivalsNearRadiusMeters,
  arrivalsNearSearchMaxMeters,
  parseArrivalsNearMilesParam,
} from "../config/arrivals";

describe("parseArrivalsNearMilesParam", () => {
  it("defaults to arrivals radius", () => {
    expect(parseArrivalsNearMilesParam(undefined)).toBe(ARRIVALS_NEAR_MILES);
    expect(parseArrivalsNearMilesParam("")).toBe(ARRIVALS_NEAR_MILES);
  });

  it("accepts nearest without a cap", () => {
    expect(parseArrivalsNearMilesParam("nearest")).toBeNull();
    expect(parseArrivalsNearMilesParam("all")).toBeNull();
  });

  it("rejects invalid numbers", () => {
    expect(parseArrivalsNearMilesParam("nope")).toBe(ARRIVALS_NEAR_MILES);
    expect(parseArrivalsNearMilesParam("-1")).toBe(ARRIVALS_NEAR_MILES);
  });
});

describe("arrivals near radius helpers", () => {
  it("uncapped search still uses the nominal radius for the map ring", () => {
    expect(arrivalsNearRadiusMeters(null)).toBeCloseTo(
      ARRIVALS_NEAR_MILES * 1609.344,
      1,
    );
    expect(arrivalsNearSearchMaxMeters(null)).toBe(Number.POSITIVE_INFINITY);
  });

  it("honors a runtime override for both cap and ring", () => {
    expect(arrivalsNearRadiusMeters(1.25)).toBeCloseTo(1.25 * 1609.344, 1);
    expect(arrivalsNearSearchMaxMeters(1.25)).toBeCloseTo(1.25 * 1609.344, 1);
  });
});