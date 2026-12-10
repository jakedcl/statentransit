import { describe, expect, it } from "vitest";
import { anchoredLineChoicePosition } from "../client/lib/line-choice-layout.ts";

describe("anchoredLineChoicePosition", () => {
  it("clamps inside the map area above the sheet", () => {
    const pos = anchoredLineChoicePosition(20, 900, 400, 800, 350);
    expect(pos.left).toBeGreaterThanOrEqual(130);
    expect(pos.top).toBeLessThanOrEqual(800 - 350 - 96);
  });
});