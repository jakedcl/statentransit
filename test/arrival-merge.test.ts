import { describe, expect, it } from "vitest";
import {
  canceledTripIds,
  mergeLiveAndScheduledArrivals,
  matchesScheduledPair,
} from "../config/arrival-merge";

describe("mergeLiveAndScheduledArrivals", () => {
  it("merges live and schedule on the same normalized trip id", () => {
    const trip = "CH_D6-Weekday-SDon-076000_MISC_115";
    const at = "2026-12-10T17:00:00Z";
    const merged = mergeLiveAndScheduledArrivals(
      [
        {
          lineRef: "MTA NYCT_SIM4C",
          routeShortName: "SIM4C",
          directionId: 0,
          destinationName: "HUGUENOT via RICHMOND AV via ARTHUR KILL",
          expectedArrivalTime: at,
          aimedArrivalTime: at,
          minutesAway: 26,
          distanceFromStopMeters: 100,
          numberOfStopsAway: 2,
          proximityText: null,
          occupancy: null,
          trackingState: "live",
          vehicleRecordedAtTime: at,
          vehicleRef: "MTA NYCT_1",
          tripId: `MTA NYCT_${trip}`,
          monitored: true,
          progressStatus: [],
          schedulePunctuality: "late",
          scheduleDeltaMinutes: 20,
          observationAgeSeconds: 5,
        },
      ],
      [
        {
          routeShortName: "SIM4C",
          directionId: 0,
          lineRef: "MTA NYCT_SIM4C",
          tripId: trip,
          headsign: "HUGUENOT via RICHMOND AV via ARTHUR KILL",
          aimedArrivalTime: "2026-12-10T16:46:00Z",
        },
      ],
      at,
      new Date(at),
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]?.trackingState).toBe("live");
    expect(merged[0]?.sources.schedule?.tripId).toBe(trip);
    expect(merged[0]?.destinationName).toContain("Huguenot");
    expect(merged[0]?.destinationName).not.toMatch(/Woodrow/i);
  });

  it("drops past aimed schedule when live exists on the same route and direction", () => {
    const at = "2026-12-10T18:00:00Z";
    const merged = mergeLiveAndScheduledArrivals(
      [
        {
          lineRef: "MTA NYCT_SIM4C",
          routeShortName: "SIM4C",
          directionId: 0,
          destinationName: "Huguenot via Arthur Kill",
          expectedArrivalTime: at,
          aimedArrivalTime: at,
          minutesAway: 10,
          distanceFromStopMeters: null,
          numberOfStopsAway: null,
          proximityText: null,
          occupancy: null,
          trackingState: "live",
          vehicleRecordedAtTime: at,
          vehicleRef: "v1",
          tripId: "MTA NYCT_live-trip",
          monitored: true,
          progressStatus: [],
          schedulePunctuality: null,
          scheduleDeltaMinutes: null,
          observationAgeSeconds: 1,
        },
      ],
      [
        {
          routeShortName: "SIM4C",
          directionId: 0,
          lineRef: "MTA NYCT_SIM4C",
          tripId: "other-trip",
          headsign: "Woodrow Rd / Boulder St",
          aimedArrivalTime: "2026-12-10T17:46:00Z",
        },
      ],
      at,
      new Date(at),
    );
    expect(merged.some((r) => r.trackingState === "scheduled")).toBe(false);
  });

  it("drops a canceled trip and leaves the neighboring scheduled trip", () => {
    const at = "2026-12-10T17:00:00Z";
    const canceledTrip = "CH_D6-Weekday-SDon-076000_MISC_115";
    const neighborTrip = "CH_D6-Weekday-SDon-080000_MISC_116";
    const live = {
      lineRef: "MTA NYCT_SIM4C",
      routeShortName: "SIM4C",
      directionId: 0 as const,
      destinationName: "Huguenot",
      expectedArrivalTime: "2026-12-10T17:10:00Z",
      aimedArrivalTime: "2026-12-10T17:10:00Z",
      minutesAway: 10,
      distanceFromStopMeters: null,
      numberOfStopsAway: null,
      proximityText: null,
      occupancy: null,
      trackingState: "cancelled",
      vehicleRecordedAtTime: at,
      vehicleRef: "MTA NYCT_9",
      tripId: `MTA NYCT_${canceledTrip}`,
      monitored: false,
      progressStatus: ["cancelled"],
      schedulePunctuality: null,
      scheduleDeltaMinutes: null,
      observationAgeSeconds: 1,
    };
    const schedule = [
      {
        routeShortName: "SIM4C",
        directionId: 0 as const,
        lineRef: "MTA NYCT_SIM4C",
        tripId: canceledTrip,
        headsign: "Huguenot",
        aimedArrivalTime: "2026-12-10T17:10:00Z",
      },
      {
        routeShortName: "SIM4C",
        directionId: 0 as const,
        lineRef: "MTA NYCT_SIM4C",
        tripId: neighborTrip,
        headsign: "Huguenot",
        aimedArrivalTime: "2026-12-10T17:40:00Z",
      },
    ];
    const merged = mergeLiveAndScheduledArrivals([live], schedule, at, new Date(at));
    expect(merged.map((row) => row.tripId)).toEqual([neighborTrip]);
    expect(merged.every((row) => row.trackingState !== "cancelled")).toBe(true);
    expect(canceledTripIds([live], schedule)).toEqual([canceledTrip]);
  });

  it("matches a canceled row with no trip id by route, direction, and time", () => {
    const at = "2026-12-10T17:00:00Z";
    const live = {
      lineRef: "MTA NYCT_SIM4C",
      routeShortName: "SIM4C",
      directionId: 0 as const,
      destinationName: "Huguenot",
      expectedArrivalTime: "2026-12-10T17:12:00Z",
      aimedArrivalTime: "2026-12-10T17:10:00Z",
      minutesAway: 10,
      distanceFromStopMeters: null,
      numberOfStopsAway: null,
      proximityText: null,
      occupancy: null,
      trackingState: "cancelled",
      vehicleRecordedAtTime: at,
      vehicleRef: null,
      tripId: null,
      monitored: false,
      progressStatus: ["cancelled"],
      schedulePunctuality: null,
      scheduleDeltaMinutes: null,
      observationAgeSeconds: 1,
    };
    const schedule = [
      {
        routeShortName: "SIM4C",
        directionId: 0 as const,
        lineRef: "MTA NYCT_SIM4C",
        tripId: "canceled-trip",
        headsign: "Huguenot",
        aimedArrivalTime: "2026-12-10T17:11:00Z",
      },
      {
        routeShortName: "SIM4C",
        directionId: 0 as const,
        lineRef: "MTA NYCT_SIM4C",
        tripId: "later-trip",
        headsign: "Huguenot",
        aimedArrivalTime: "2026-12-10T17:40:00Z",
      },
      {
        routeShortName: "SIM4C",
        directionId: 1 as const,
        lineRef: "MTA NYCT_SIM4C",
        tripId: "other-direction",
        headsign: "Midtown",
        aimedArrivalTime: "2026-12-10T17:10:00Z",
      },
    ];
    const merged = mergeLiveAndScheduledArrivals([live], schedule, at, new Date(at));
    expect(merged.map((row) => row.tripId).sort()).toEqual(["later-trip", "other-direction"]);
    expect(canceledTripIds([live], schedule)).toEqual(["canceled-trip"]);
  });
});

describe("matchesScheduledPair", () => {
  it("matches on trip id after prefix normalization", () => {
    const live = {
      routeShortName: "SIM4C",
      directionId: 0 as const,
      trackingState: "live",
      tripId: "MTA NYCT_trip-x",
      aimedArrivalTime: "2026-12-10T20:00:00Z",
      expectedArrivalTime: "2026-12-10T20:00:00Z",
    };
    const sched = {
      routeShortName: "SIM4C",
      directionId: 0 as const,
      lineRef: "MTA NYCT_SIM4C",
      tripId: "trip-x",
      headsign: "Huguenot",
      aimedArrivalTime: "2026-12-10T12:00:00Z",
    };
    expect(matchesScheduledPair(live as never, sched)).toBe(true);
  });
});