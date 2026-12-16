import { describe, expect, it } from "vitest";
import {
  formatInlineLiveMinutes,
  formatInlineScheduledTimes,
  groupArrivalsByHeadsign,
} from "../client/lib/arrival-list-display";
import type { StopArrival } from "../client/lib/types";

function live(
  minutesAway: number | null,
  destination = "MIDTOWN",
  vehicleRef = "v1",
): StopArrival {
  return {
    routeShortName: "SIM3C",
    directionId: 0,
    destinationName: destination,
    minutesAway,
    expectedArrivalTime: null,
    aimedArrivalTime: null,
    trackingState: minutesAway === null ? "untracked" : "live",
    vehicleRef,
    lineRef: "MTA NYCT_SIM3C",
    tripId: vehicleRef,
    numberOfStopsAway: null,
    proximityText: null,
    occupancy: null,
    schedulePunctuality: "unknown",
    scheduleDeltaMinutes: null,
    observationAgeSeconds: null,
    distanceFromStopMeters: null,
  };
}

function scheduled(
  iso: string,
  destination = "MIDTOWN",
  id = "t1",
): StopArrival {
  return {
    ...live(60, destination, id),
    minutesAway: 60,
    aimedArrivalTime: iso,
    trackingState: "scheduled",
  };
}

describe("groupArrivalsByHeadsign", () => {
  it("merges same headsign live rows", () => {
    const groups = groupArrivalsByHeadsign([
      live(8),
      live(24, "MIDTOWN", "v2"),
      live(5, "SOHO"),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].arrivals).toHaveLength(2);
    expect(groups[1].destinationName).toBe("SOHO");
  });

  it("does not merge different tracking states", () => {
    const groups = groupArrivalsByHeadsign([
      live(8),
      scheduled("2026-12-16T21:44:00.000Z"),
    ]);
    expect(groups).toHaveLength(2);
  });
});

describe("formatInlineLiveMinutes", () => {
  it("formats numeric list with one unit", () => {
    expect(formatInlineLiveMinutes([8, 24, 33])).toEqual({
      text: "8, 24, 33 min",
      ariaLabel: "8 minutes, 24 minutes, 33 minutes",
    });
  });

  it("handles Now with following minutes", () => {
    expect(formatInlineLiveMinutes([0, 10, 24])).toEqual({
      text: "Now, 10, 24 min",
      ariaLabel: "Now, 10 minutes, 24 minutes",
    });
  });

  it("handles Now alone", () => {
    expect(formatInlineLiveMinutes([0])).toEqual({
      text: "Now",
      ariaLabel: "Now",
    });
  });
});

describe("formatInlineScheduledTimes", () => {
  const nyAfternoon = new Date("2026-12-16T17:00:00.000-05:00");

  it("collapses shared PM on the same day", () => {
    const { text } = formatInlineScheduledTimes(
      ["2026-12-16T16:44:00.000-05:00", "2026-12-16T16:54:00.000-05:00"],
      nyAfternoon,
    );
    expect(text).toMatch(/^Scheduled 4:44, 4:54 PM$/);
  });

  it("keeps full labels across meridiems", () => {
    const { text } = formatInlineScheduledTimes(
      ["2026-12-16T11:44:00.000-05:00", "2026-12-16T16:54:00.000-05:00"],
      nyAfternoon,
    );
    expect(text).toBe("Scheduled 11:44 AM, 4:54 PM");
  });
});