import { describe, expect, it } from "vitest";
import { nyInputValue, parseNyInput } from "../client/lib/schedule-clock";

describe("New York schedule clock", () => {
  it("uses local service dates across midnight and daylight saving changes", () => {
    expect(nyInputValue(new Date("2026-01-01T04:59Z"))).toBe("2025-12-31T23:59");
    expect(parseNyInput("2026-01-01T00:00")?.toISOString()).toBe("2026-01-01T05:00:00.000Z");
    expect(parseNyInput("2026-07-01T12:30")?.toISOString()).toBe("2026-07-01T16:30:00.000Z");
    expect(parseNyInput("2026-03-08T02:30")).toBeNull();
    expect(parseNyInput("2026-11-01T01:30")?.toISOString()).toBe("2026-11-01T05:30:00.000Z");
  });
});
