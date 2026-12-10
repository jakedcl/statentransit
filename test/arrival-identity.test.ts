import { describe, expect, it } from "vitest";
import {
  arrivalIdentityKey,
  assertArrivalsDisplayable,
  dedupeArrivals,
  normalizeTripId,
  preferLiveOverScheduled,
  vehicleIdentityKey,
} from "../config/arrival-identity";

describe("normalizeTripId", () => {
  it("strips MTA NYCT prefix from SIRI dated journey refs", () => {
    expect(normalizeTripId("MTA NYCT_CH_D6-Weekday-SDon-073500_MISC_172")).toBe(
      "CH_D6-Weekday-SDon-073500_MISC_172",
    );
    expect(normalizeTripId("CH_D6-Weekday-SDon-073500_MISC_172")).toBe(
      "CH_D6-Weekday-SDon-073500_MISC_172",
    );
  });
});

describe("arrivalIdentityKey", () => {
  it("matches live and scheduled rows for the same GTFS trip", () => {
    const trip = "CH_D6-Weekday-SDon-073500_MISC_172";
    const live = {
      routeShortName: "SIM33",
      tripId: `MTA NYCT_${trip}`,
      vehicleRef: "MTA NYCT_1648",
      trackingState: "live",
    };
    const scheduled = {
      routeShortName: "SIM33",
      tripId: trip,
      vehicleRef: null,
      trackingState: "scheduled",
    };
    expect(arrivalIdentityKey(live)).toBe(arrivalIdentityKey(scheduled));
  });

  it("dedupes scheduled trips across weak keys when trip id is set", () => {
    const rows = dedupeArrivals([
      {
        routeShortName: "SIM1",
        tripId: "trip-a",
        trackingState: "scheduled",
        aimedArrivalTime: "2026-12-09T12:00:00Z",
      },
      {
        routeShortName: "SIM1",
        tripId: "trip-a",
        trackingState: "scheduled",
        aimedArrivalTime: "2026-12-09T12:05:00Z",
      },
    ]);
    expect(rows).toHaveLength(1);
  });
});

describe("preferLiveOverScheduled", () => {
  it("keeps live when scheduled shares the trip key", () => {
    const trip = "shared-trip";
    const merged = dedupeArrivals(
      [
        {
          routeShortName: "SIM3C",
          tripId: trip,
          trackingState: "scheduled",
          minutesAway: 10,
        },
        {
          routeShortName: "SIM3C",
          tripId: `MTA NYCT_${trip}`,
          vehicleRef: "v1",
          trackingState: "live",
          minutesAway: 8,
        },
      ],
      { onDuplicate: preferLiveOverScheduled },
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]?.trackingState).toBe("live");
  });
});

describe("assertArrivalsDisplayable", () => {
  it("throws when a scheduled row has no trip or vehicle", () => {
    expect(() =>
      assertArrivalsDisplayable([
        {
          routeShortName: "SIM1",
          trackingState: "scheduled",
          tripId: null,
          vehicleRef: null,
        },
      ]),
    ).toThrow(/missing trip\/vehicle identity/);
  });

  it("allows scheduled rows with trip id", () => {
    expect(() =>
      assertArrivalsDisplayable([
        {
          routeShortName: "SIM1",
          trackingState: "scheduled",
          tripId: "trip-1",
        },
      ]),
    ).not.toThrow();
  });
});

describe("vehicleIdentityKey", () => {
  it("prefers trip id over vehicle ref", () => {
    expect(
      vehicleIdentityKey({
        tripId: "MTA NYCT_trip-x",
        vehicleRef: "bus-1",
      }),
    ).toBe("trip:trip-x");
  });
});