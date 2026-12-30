import { describe, expect, it } from "vitest";
import { travelDirectionFilterLabel } from "../config/travel-direction-filter.ts";
import {
  MAP_DIRECTION_FILTERS,
  mapDirectionFilter,
  nextMapDirection,
} from "../client/lib/travel-direction-layer.ts";
import type { SceneTrip } from "../client/shell/scene.tsx";

describe("map direction choices", () => {
  it("offers both directions first, then each one", () => {
    expect(MAP_DIRECTION_FILTERS.map(travelDirectionFilterLabel)).toEqual([
      "Both",
      "To Manhattan",
      "To Staten Island",
    ]);
  });

  it("steps through all three and back to both", () => {
    expect(nextMapDirection("all")).toBe("to_manhattan");
    expect(nextMapDirection("to_manhattan")).toBe("to_staten_island");
    expect(nextMapDirection("to_staten_island")).toBe("all");
  });
});

describe("direction the map shows", () => {
  it("follows the saved filter until the page has its own", () => {
    const saved = { travelDirectionFilter: "to_manhattan", trip: null } as const;
    expect(mapDirectionFilter({ ...saved, pageDirection: null })).toBe("to_manhattan");
    expect(mapDirectionFilter({ ...saved, pageDirection: "to_staten_island" })).toBe(
      "to_staten_island",
    );
    expect(mapDirectionFilter({ ...saved, pageDirection: "all" })).toBe("all");
  });

  it("filters nothing under a planned trip", () => {
    expect(
      mapDirectionFilter({
        travelDirectionFilter: "to_manhattan",
        pageDirection: null,
        trip: {} as SceneTrip,
      }),
    ).toBe("all");
  });
});
