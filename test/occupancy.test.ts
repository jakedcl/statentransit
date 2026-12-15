import { describe, expect, it } from "vitest";
import {
  occupancyDisplayLabel,
  occupancyLevel,
  shouldShowOccupancy,
} from "../client/lib/occupancy";
import { formatOccupancyFrom } from "../client/lib/format";

describe("occupancy fallback", () => {
  it("hides occupancy UI when the feed omits passenger data", () => {
    expect(shouldShowOccupancy(null)).toBe(false);
    expect(shouldShowOccupancy({})).toBe(false);
    expect(occupancyDisplayLabel(null)).toBeNull();
    expect(occupancyDisplayLabel({})).toBeNull();
    expect(formatOccupancyFrom(null)).toBeNull();
    expect(formatOccupancyFrom({})).toBeNull();
  });

  it("keeps crowding labels when occupancy is present", () => {
    expect(occupancyLevel({ loadFactor: "manySeatsAvailable" }).label).toBe(
      "Lots of room",
    );
    expect(occupancyLevel({ loadFactor: "fewSeatsAvailable" }).label).toBe(
      "Some seats",
    );
    expect(occupancyDisplayLabel({ loadFactor: "standingAvailable" })).toBe(
      "Packed",
    );
  });
});