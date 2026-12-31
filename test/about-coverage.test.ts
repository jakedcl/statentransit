import { describe, expect, it } from "vitest";
import { scheduleThroughLabel } from "../client/lib/about-coverage";

describe("About schedule dates", () => {
  it("formats a coverage day without shifting it", () => {
    expect(scheduleThroughLabel("20270327")).toBe("March 27, 2027");
    expect(scheduleThroughLabel("20280117")).toBe("January 17, 2028");
    expect(scheduleThroughLabel(null)).toBeNull();
    expect(scheduleThroughLabel("2027-03-27")).toBeNull();
  });
});
