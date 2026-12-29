import { describe, expect, it } from "vitest";
import { travelDirectionFilterLabel } from "../config/travel-direction-filter.ts";
import { MAP_DIRECTION_FILTERS } from "../client/lib/travel-direction-layer.ts";

describe("map direction choices", () => {
  it("offers both directions first, then each one", () => {
    expect(MAP_DIRECTION_FILTERS.map(travelDirectionFilterLabel)).toEqual([
      "Both",
      "To Manhattan",
      "To Staten Island",
    ]);
  });
});
