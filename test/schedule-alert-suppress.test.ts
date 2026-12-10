import { describe, expect, it } from "vitest";
import { shouldSuppressScheduledForRoute } from "../config/schedule-alert-suppress";

describe("shouldSuppressScheduledForRoute", () => {
  it("detects detour language on an affected line", () => {
    expect(
      shouldSuppressScheduledForRoute(
        [
          {
            summary: "Buses are detouring",
            description: "Use alternate stops",
            affectedLineRefs: ["MTA NYCT_SIM4C"],
          },
        ],
        "SIM4C",
      ),
    ).toBe(true);
  });

  it("ignores unrelated routes", () => {
    expect(
      shouldSuppressScheduledForRoute(
        [
          {
            summary: "Detour",
            affectedLineRefs: ["MTA NYCT_SIM8"],
          },
        ],
        "SIM4C",
      ),
    ).toBe(false);
  });
});