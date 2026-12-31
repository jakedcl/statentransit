import { describe, expect, it } from "vitest";
import {
  formatPlanSearch,
  parsePlanSearch,
  PLAN_LABEL_MAX,
} from "../client/lib/plan-url";

const CSI = {
  kind: "point" as const,
  lat: 40.60877,
  lon: -74.15326,
  label: "College of Staten Island",
};

describe("plan URL", () => {
  it("round-trips a GPS start, a labeled place, and a trip id with a plus", () => {
    const search = formatPlanSearch({
      from: { kind: "me" },
      to: CSI,
      trip: "MTA NYCT_SIM4+0700",
      at: null,
      focusTo: false,
    });
    expect(search).toContain("from=me");
    expect(search).toContain("trip=MTA+NYCT_SIM4%2B0700");
    expect(parsePlanSearch(search)).toEqual({
      from: { kind: "me" },
      to: CSI,
      trip: "MTA NYCT_SIM4+0700",
      at: null,
      focusTo: false,
    });
    expect(parsePlanSearch(`?${search}`).trip).toBe("MTA NYCT_SIM4+0700");
  });

  it("keeps /plan?to=1 and drops places outside the service area", () => {
    expect(parsePlanSearch("to=1")).toEqual({
      from: null,
      to: null,
      trip: null,
      at: null,
      focusTo: true,
    });
    expect(formatPlanSearch({ from: null, to: null, trip: null, at: null, focusTo: true })).toBe("to=1");

    const outside = parsePlanSearch("from=40.7,-73.9,Home&to=51.5,-0.12,London&trip=");
    expect(outside.from).toEqual({
      kind: "point",
      lat: 40.7,
      lon: -73.9,
      label: "Home",
    });
    expect(outside.to).toBeNull();
    expect(outside.trip).toBeNull();
  });

  it("caps labels, ignores junk coordinates, and treats labels as text", () => {
    const long = "A".repeat(PLAN_LABEL_MAX + 12);
    const parsed = parsePlanSearch(
      `to=40.60877,-74.15326,${encodeURIComponent(long)}`,
    );
    expect(parsed.to?.kind).toBe("point");
    if (parsed.to?.kind === "point") {
      expect(parsed.to.label).toHaveLength(PLAN_LABEL_MAX);
    }

    expect(parsePlanSearch("from=nope&to=abc,def,Place").from).toBeNull();
    expect(parsePlanSearch("to=40.6,-74.1,<b>Hi</b>").to).toEqual({
      kind: "point",
      lat: 40.6,
      lon: -74.1,
      label: "<b>Hi</b>",
    });
    expect(parsePlanSearch("from=me").from).toEqual({ kind: "me" });
    expect(parsePlanSearch("to=me").to).toBeNull();
  });

  it("keeps a New York leave time and drops a time that cannot exist", () => {
    const search = formatPlanSearch({
      from: { kind: "me" },
      to: CSI,
      trip: null,
      at: "2026-12-30T17:00",
      focusTo: false,
    });
    expect(search).toContain("at=2026-12-30T17%3A00");
    expect(parsePlanSearch(search).at).toBe("2026-12-30T17:00");
    expect(parsePlanSearch("at=2026-03-08T02:30").at).toBeNull();
    expect(parsePlanSearch("at=tomorrow").at).toBeNull();
  });
});
