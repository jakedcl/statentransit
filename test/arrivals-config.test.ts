import { describe, expect, it } from "vitest";
import {
  ARRIVALS_NEAR_MILES,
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