import { describe, expect, it } from "vitest";
import { geocodeCacheKey } from "../src/mta/geosearch";

describe("geocodeCacheKey", () => {
  it("normalizes whitespace and case without storing raw coords", () => {
    expect(geocodeCacheKey("  Pearl   St ")).toBe(
      geocodeCacheKey("pearl st"),
    );
    expect(geocodeCacheKey("pearl st")).toContain("pearl%20st");
    expect(geocodeCacheKey("pearl st")).toContain("/geocode/v3/");
  });

  it("keys focus separately from the default", () => {
    const base = geocodeCacheKey("port authority");
    const biased = geocodeCacheKey("port authority", { lat: 40.753, lon: -73.977 });
    expect(biased).not.toBe(base);
    expect(biased).toContain("40.753");
  });
});