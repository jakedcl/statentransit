import { describe, expect, it } from "vitest";
import {
  occupancyLevel,
  PASSENGER_INFO_UNAVAILABLE,
} from "../client/lib/occupancy";
import { formatOccupancyFrom } from "../client/lib/format";

describe("occupancy fallback", () => {
  it("uses one label when the feed omits occupancy", () => {
    expect(occupancyLevel(null).label).toBe(PASSENGER_INFO_UNAVAILABLE);
    expect(occupancyLevel({}).label).toBe(PASSENGER_INFO_UNAVAILABLE);
    expect(formatOccupancyFrom(null)).toBe(PASSENGER_INFO_UNAVAILABLE);
    expect(formatOccupancyFrom({})).toBe(PASSENGER_INFO_UNAVAILABLE);
  });
});