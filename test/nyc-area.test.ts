import { describe, expect, it } from "vitest";
import { isInNycServiceArea } from "../config/nyc-area";

describe("NYC service area", () => {
  it("includes Manhattan, Staten Island, and Brooklyn corridor", () => {
    expect(isInNycServiceArea(40.7396, -73.9897)).toBe(true);
    expect(isInNycServiceArea(40.6437, -74.0735)).toBe(true);
    expect(isInNycServiceArea(40.683, -73.978)).toBe(true);
  });

  it("excludes far-off points", () => {
    expect(isInNycServiceArea(41.2, -74)).toBe(false);
  });
});