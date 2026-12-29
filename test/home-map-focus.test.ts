import { describe, expect, it } from "vitest";
import { focusOnFarStop, shouldFocusHomeMap } from "../client/lib/home-map-focus";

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

describe("focusOnFarStop", () => {
  it("centers between you and the stop, zooming out further for a longer way", () => {
    const near = focusOnFarStop({ lat: 40.72, lon: -74.05 }, { lat: 40.715, lon: -74.014 });
    const far = focusOnFarStop({ lat: 40.68, lon: -73.85 }, { lat: 40.711, lon: -74.003 });
    expect(near.lat).toBeCloseTo(40.7175);
    expect(near.lon).toBeCloseTo(-74.032);
    expect(near.zoom).toBeGreaterThan(far.zoom);
    expect(near.zoom).toBeLessThan(14);
  });
});
