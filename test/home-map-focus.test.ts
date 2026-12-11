import { describe, expect, it } from "vitest";
import { shouldFocusHomeMap } from "../client/lib/home-map-focus";

const here = { lat: 40.6135, lon: -74.1235 };

describe("shouldFocusHomeMap", () => {
  it("focuses on the first location", () => {
    expect(shouldFocusHomeMap(null, here)).toBe(true);
  });
  it("ignores GPS drift so the map is not pulled back after panning", () => {
    expect(shouldFocusHomeMap(here, { lat: here.lat + 0.0003, lon: here.lon - 0.0002 })).toBe(false);
    expect(shouldFocusHomeMap(here, { lat: here.lat + 0.004, lon: here.lon })).toBe(false);
  });
  it("re-focuses after a real jump", () => {
    expect(shouldFocusHomeMap(here, { lat: 40.712, lon: -74.0082 })).toBe(true);
  });
});
