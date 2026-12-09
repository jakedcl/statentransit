import { describe, expect, it } from "vitest";
import {
  BUNDLE_STRIPE_SPACING_M,
  offsetLineStringMeters,
  refineLineForMap,
  haversineMeters,
} from "../client/lib/bundle-line-geometry";

describe("refineLineForMap", () => {
  it("adds points on long spans and sharp turns", () => {
    const elbow: [number, number][] = [
      [40.7, -74.02],
      [40.71, -74.02],
      [40.71, -74.0],
    ];
    const refined = refineLineForMap(elbow, { spacingM: 20, cornerDeg: 20 });
    expect(refined.length).toBeGreaterThan(elbow.length);
  });
});

describe("offsetLineStringMeters", () => {
  it("keeps offset lines roughly parallel on a straight segment", () => {
    const line: [number, number][] = [
      [40.75, -74.0],
      [40.76, -74.0],
      [40.77, -74.0],
    ];
    const center = refineLineForMap(line, { spacingM: 40 });
    const left = offsetLineStringMeters(center, BUNDLE_STRIPE_SPACING_M);
    const right = offsetLineStringMeters(center, -BUNDLE_STRIPE_SPACING_M);
    const mid = haversineMeters(left[1], right[1]);
    expect(mid).toBeGreaterThan(BUNDLE_STRIPE_SPACING_M * 1.6);
    expect(mid).toBeLessThan(BUNDLE_STRIPE_SPACING_M * 2.4);
  });
});