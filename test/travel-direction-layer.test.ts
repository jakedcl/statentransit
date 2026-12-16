import { describe, expect, it } from "vitest";
import { nextTravelDirectionAfterPillTap } from "../client/lib/travel-direction-layer.ts";

describe("nextTravelDirectionAfterPillTap", () => {
  it("selects a direction when none is active", () => {
    expect(nextTravelDirectionAfterPillTap("all", "to_manhattan")).toBe("to_manhattan");
    expect(nextTravelDirectionAfterPillTap("all", "to_staten_island")).toBe("to_staten_island");
  });

  it("clears to all when the active pill is tapped again", () => {
    expect(nextTravelDirectionAfterPillTap("to_manhattan", "to_manhattan")).toBe("all");
    expect(nextTravelDirectionAfterPillTap("to_staten_island", "to_staten_island")).toBe("all");
  });

  it("switches direction when the other pill is tapped", () => {
    expect(nextTravelDirectionAfterPillTap("to_manhattan", "to_staten_island")).toBe(
      "to_staten_island",
    );
    expect(nextTravelDirectionAfterPillTap("to_staten_island", "to_manhattan")).toBe(
      "to_manhattan",
    );
  });
});