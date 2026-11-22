import { describe, expect, it } from "vitest";
import { crowdingBadge } from "../client/lib/crowding";

describe("crowdingBadge", () => {
  it("shows nothing when occupancy unknown", () => {
    expect(crowdingBadge(null)).toBeNull();
    expect(crowdingBadge({})).toBeNull();
  });

  it("maps standing to Standing room", () => {
    expect(crowdingBadge({ summary: "standingAvailable" })).toBe(
      "Standing room",
    );
  });

  it("maps full to Full", () => {
    expect(crowdingBadge({ summary: "full", passengerCount: 58, capacity: 60 }))
      .toBe("Full");
  });
});