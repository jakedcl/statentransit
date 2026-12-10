import { describe, expect, it } from "vitest";
import { mapNeedsCompassControl } from "../client/lib/map-controls-state";

describe("mapNeedsCompassControl", () => {
  it("hides at north and zero pitch", () => {
    expect(mapNeedsCompassControl(0, 0)).toBe(false);
    expect(mapNeedsCompassControl(0.2, 0.2)).toBe(false);
  });

  it("shows when bearing or pitch exceeds epsilon", () => {
    expect(mapNeedsCompassControl(12, 0)).toBe(true);
    expect(mapNeedsCompassControl(-3, 0)).toBe(true);
    expect(mapNeedsCompassControl(0, 8)).toBe(true);
  });
});