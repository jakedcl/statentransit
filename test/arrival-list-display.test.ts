import { describe, expect, it } from "vitest";
import {
  formatInlineLiveMinutes,
  formatInlineScheduledTimes,
  groupArrivalRowsByHeadsign,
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

describe("groupArrivalRowsByHeadsign", () => {
  it("merges all live buses for the same headsign", () => {
    const rows = groupArrivalRowsByHeadsign([
      live(8),
      live(24, "MIDTOWN", "v2"),
      live(5, "SOHO"),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].arrivals).toHaveLength(2);
    expect(rows[1].destinationName).toBe("SOHO");
  });

  it("splits live and scheduled into separate rows", () => {
    const rows = groupArrivalRowsByHeadsign([
      live(8),
      scheduled("2026-12-16T21:44:00.000Z"),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].scheduled).toBe(false);
    expect(rows[1].scheduled).toBe(true);
    expect(rows[1].showDestination).toBe(false);
  });

  it("combines interleaved live and scheduled for one headsign", () => {
    const rows = groupArrivalRowsByHeadsign([
      live(16),
      scheduled("2026-12-16T21:44:00.000Z"),
      live(32, "MIDTOWN", "v2"),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].scheduled).toBe(false);
    expect(rows[0].arrivals.map((a) => a.minutesAway)).toEqual([16, 32]);
    expect(rows[1].scheduled).toBe(true);
    expect(rows[1].showDestination).toBe(false);
  });
});

describe("formatInlineLiveMinutes", () => {
  it("formats numeric list with one unit", () => {
    expect(formatInlineLiveMinutes([8, 24, 33])).toEqual({
      text: "8, 24, 33 min",
      ariaLabel: "8 minutes, 24 minutes, 33 minutes",
      hasUnit: true,
    });
  });

  it("filters null minutes when some values are known", () => {
    expect(formatInlineLiveMinutes([16, null, 32])).toEqual({
      text: "16, 32 min",
      ariaLabel: "16 minutes, 32 minutes",
      hasUnit: true,
    });
  });

  it("handles Now with following minutes", () => {
    expect(formatInlineLiveMinutes([0, 10, 24])).toEqual({
      text: "Now, 10, 24 min",
      ariaLabel: "Now, 10 minutes, 24 minutes",
      hasUnit: true,
    });
  });

  it("sorts live minutes ascending so Now is first", () => {
    expect(formatInlineLiveMinutes([49, 0])).toMatchObject({
      text: "Now, 49 min",
      hasUnit: true,
    });
  });

  it("handles Now alone", () => {
    expect(formatInlineLiveMinutes([0])).toEqual({
      text: "Now",
      ariaLabel: "Now",
      hasUnit: false,
    });
  });

  it("falls back to em dash when every minute is null", () => {
    expect(formatInlineLiveMinutes([null, null])).toEqual({
      text: "—, —",
      ariaLabel: "Time unavailable, Time unavailable",
      hasUnit: false,
    });
  });
});

describe("formatInlineScheduledTimes", () => {
  const nyAfternoon = new Date("2026-12-16T17:00:00.000-05:00");

  it("collapses shared PM on the same day", () => {
    const { timeSegments } = formatInlineScheduledTimes(
      ["2026-12-16T16:44:00.000-05:00", "2026-12-16T16:54:00.000-05:00"],
      nyAfternoon,
    );
    expect(timeSegments).toEqual(["4:44", "4:54\u00a0PM"]);
  });

  it("keeps full labels across meridiems", () => {
    const { timeSegments } = formatInlineScheduledTimes(
      ["2026-12-16T11:44:00.000-05:00", "2026-12-16T16:54:00.000-05:00"],
      nyAfternoon,
    );
    expect(timeSegments.map((s) => s.replace(/\u00a0/g, " "))).toEqual([
      "11:44 AM",
      "4:54 PM",
    ]);
  });

  it("puts meridiem only on the last time when three share PM", () => {
    const { timeSegments } = formatInlineScheduledTimes(
      [
        "2026-12-16T19:31:00.000-05:00",
        "2026-12-16T19:49:00.000-05:00",
        "2026-12-16T20:08:00.000-05:00",
      ],
      nyAfternoon,
    );
    expect(timeSegments).toEqual(["7:31", "7:49", "8:08\u00a0PM"]);
  });

  const texts = (isos: string[]) =>
    formatInlineScheduledTimes(isos, nyAfternoon).timeSegments.map((s) => s.replace(/\u00a0/g, " "));

  it("says Tomorrow and AM once when every time shares them", () => {
    expect(
      texts([
        "2026-12-17T05:27:00.000-05:00",
        "2026-12-17T05:43:00.000-05:00",
        "2026-12-17T06:02:00.000-05:00",
      ]),
    ).toEqual(["Tomorrow 5:27", "5:43", "6:02 AM"]);
  });

  it("names the day again only when it changes", () => {
    expect(
      texts([
        "2026-12-16T23:50:00.000-05:00",
        "2026-12-17T05:27:00.000-05:00",
        "2026-12-17T05:43:00.000-05:00",
        "2026-12-18T05:27:00.000-05:00",
      ]),
    ).toEqual(["11:50 PM", "Tomorrow 5:27", "5:43 AM", "Fri 5:27 AM"]);
  });

  it("reads out every day in full", () => {
    expect(
      formatInlineScheduledTimes(
        ["2026-12-17T05:27:00.000-05:00", "2026-12-17T05:43:00.000-05:00"],
        nyAfternoon,
      ).ariaLabel,
    ).toBe("Scheduled Tomorrow 5:27 AM, Tomorrow 5:43 AM");
  });
});
