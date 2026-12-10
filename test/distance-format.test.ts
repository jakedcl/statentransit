import { describe, expect, it } from "vitest";
import { formatDistanceImperial } from "../config/distance-format";

describe("formatDistanceImperial", () => {
  it("rounds sub-0.1 mi to nearest 50 ft", () => {
    expect(formatDistanceImperial(137)).toBe("450 ft");
    expect(formatDistanceImperial(76)).toBe("250 ft");
  });

  it("shows one decimal mile at or above 0.1 mi", () => {
    expect(formatDistanceImperial(0.1 * 1609.344)).toBe("0.1 mi");
    expect(formatDistanceImperial(2092)).toBe("1.3 mi");
  });
});