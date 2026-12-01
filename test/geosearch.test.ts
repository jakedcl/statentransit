import { describe, expect, it } from "vitest";
import { geocodeCacheKey } from "../src/mta/geosearch";

describe("geocodeCacheKey", () => {
  it("normalizes whitespace and case without storing raw coords", () => {
    expect(geocodeCacheKey("  Pearl   St ")).toBe(
      geocodeCacheKey("pearl st"),
    );
    expect(geocodeCacheKey("pearl st")).toContain("pearl%20st");
    expect(geocodeCacheKey("pearl st")).toContain("/geocode/v2/");
  });
});