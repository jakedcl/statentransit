import { describe, expect, it } from "vitest";
import { SERVICE_WINDOW_MINUTES } from "../config/service-window";
import { stopAllowsPickup } from "../config/stop-route-service";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import { gtfsTimetable } from "../src/gtfs/timetable-data";
import {
  canceledTripIdsAtStop,
  matchesScheduledPair,
  mergeStopArrivalsWithSchedule,
} from "../src/mta/stop-arrivals-merge";
import type { StopArrival } from "../src/mta/types";
import {
  stopHasServiceWithinMinutes,
  stopNextServiceIso,
} from "../client/lib/nearby-stop-service";

function liveArrival(
  partial: Partial<StopArrival> & Pick<StopArrival, "routeShortName" | "aimedArrivalTime">,
): StopArrival {
  return {
    lineRef: `MTA NYCT_${partial.routeShortName}`,
    destinationName: "MIDTOWN",
    expectedArrivalTime: partial.expectedArrivalTime ?? partial.aimedArrivalTime,
    minutesAway: partial.minutesAway ?? 5,
    distanceFromStopMeters: null,
    numberOfStopsAway: null,
    proximityText: null,
    occupancy: null,
    trackingState: "live",
    vehicleRecordedAtTime: null,
    vehicleRef: partial.vehicleRef ?? "bus-1",
    tripId: partial.tripId ?? null,
    monitored: true,
    progressStatus: [],
    schedulePunctuality: null,
    scheduleDeltaMinutes: null,
    observationAgeSeconds: null,
    directionId: partial.directionId ?? 0,
    ...partial,
  };
}

describe("mergeStopArrivalsWithSchedule", () => {
  it("sets tripId on scheduled timetable rows", () => {
    const at = "2026-12-09T17:00:00Z";
    const merged = mergeStopArrivalsWithSchedule([], "200097", at, new Date(at));
    const scheduled = merged.filter((a) => a.trackingState === "scheduled");
    expect(scheduled.length).toBeGreaterThan(0);
    expect(scheduled.every((a) => a.tripId?.trim())).toBe(true);
    expect(
      scheduled.every(
        (a) => !/WOODROW RD\/BOULDER ST/i.test(a.destinationName) || a.sources?.schedule,
      ),
    ).toBe(true);
  });

  it("adds scheduled trips when SIRI has no live visit", () => {
    const at = "2026-12-09T17:00:00Z";
    const stopId = "200097";
    const merged = mergeStopArrivalsWithSchedule([], stopId, at, new Date(at));
    expect(merged.some((a) => a.trackingState === "scheduled")).toBe(true);
    const scheduled = merged.filter((a) => a.trackingState === "scheduled");
    expect(new Set(scheduled.map((a) => a.routeShortName)).size).toBeGreaterThan(0);
  });

  it("does not duplicate a live row when aimed time matches schedule", () => {
    const stopId = "200097";
    const at = "2026-12-09T17:00:00Z";
    const sample = mergeStopArrivalsWithSchedule([], stopId, at, new Date(at)).find(
      (a) => a.trackingState === "scheduled" && a.aimedArrivalTime,
    );
    expect(sample).toBeTruthy();
    const live = liveArrival({
      routeShortName: sample!.routeShortName,
      aimedArrivalTime: sample!.aimedArrivalTime,
      expectedArrivalTime: sample!.aimedArrivalTime,
      minutesAway: 5,
      directionId: sample!.directionId ?? 0,
    });
    expect(
      matchesScheduledPair(live, {
        routeShortName: sample!.routeShortName,
        directionId: (sample!.directionId ?? 0) as 0 | 1,
        lineRef: `MTA NYCT_${sample!.routeShortName}`,
        tripId: sample!.tripId ?? "trip",
        headsign: sample!.destinationName,
        aimedArrivalTime: sample!.aimedArrivalTime!,
      }),
    ).toBe(true);
    const merged = mergeStopArrivalsWithSchedule([live], stopId, at, new Date(at));
    const aimed = sample!.aimedArrivalTime;
    expect(
      merged.some(
        (a) =>
          a.trackingState === "live" &&
          a.aimedArrivalTime === aimed &&
          a.routeShortName === sample!.routeShortName,
      ),
    ).toBe(true);
    expect(merged.some((a) => a.trackingState === "live")).toBe(true);
    expect(
      merged.filter(
        (a) =>
          a.trackingState === "scheduled" &&
          a.routeShortName === sample!.routeShortName &&
          a.directionId === sample!.directionId,
      ).length,
    ).toBeLessThan(
      mergeStopArrivalsWithSchedule([], stopId, at, new Date(at)).filter(
        (a) =>
          a.trackingState === "scheduled" &&
          a.routeShortName === sample!.routeShortName &&
          a.directionId === sample!.directionId,
      ).length,
    );
  });

  it("keeps pickup-only rows out via board-stop catalog", () => {
    const allows = stopAllowsPickup(
      {
        routeDirectionBoardStops: gtfsSchedule.routeDirectionBoardStops,
        routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns,
      },
      "200400",
      "SIM33",
      1,
    );
    expect(allows).toBe(false);
  });

  it("hides a canceled timetable trip and keeps the next trip on that route", () => {
    const stopId = "200097";
    const at = "2026-12-09T17:00:00Z";
    const scheduled = mergeStopArrivalsWithSchedule([], stopId, at, new Date(at)).filter(
      (a) => a.trackingState === "scheduled" && a.tripId && a.aimedArrivalTime,
    );
    const target = scheduled[0];
    expect(target).toBeTruthy();
    const neighbor = scheduled.find(
      (a) =>
        a.routeShortName === target!.routeShortName &&
        a.directionId === target!.directionId &&
        a.tripId !== target!.tripId,
    );
    expect(neighbor).toBeTruthy();
    const canceled = liveArrival({
      routeShortName: target!.routeShortName,
      directionId: target!.directionId ?? 0,
      aimedArrivalTime: target!.aimedArrivalTime,
      expectedArrivalTime: target!.aimedArrivalTime,
      tripId: `MTA NYCT_${target!.tripId}`,
      trackingState: "cancelled",
      monitored: false,
    });
    const merged = mergeStopArrivalsWithSchedule([canceled], stopId, at, new Date(at));
    expect(merged.some((a) => a.tripId === target!.tripId)).toBe(false);
    expect(merged.some((a) => a.trackingState === "cancelled")).toBe(false);
    expect(merged.some((a) => a.tripId === neighbor!.tripId)).toBe(true);
    expect(canceledTripIdsAtStop([canceled], stopId, new Date(at))).toContain(target!.tripId);
  });

  it(`caps at most ${3} visits per route after merge`, () => {
    const stopId = "200097";
    const at = "2026-12-09T17:00:00Z";
    const merged = mergeStopArrivalsWithSchedule([], stopId, at, new Date(at));
    const counts = new Map<string, number>();
    for (const a of merged) {
      counts.set(a.routeShortName, (counts.get(a.routeShortName) ?? 0) + 1);
    }
    for (const n of counts.values()) {
      expect(n).toBeLessThanOrEqual(3);
    }
  });
});

describe("stop card fallback helpers", () => {
  it("uses SERVICE_WINDOW_MINUTES for soon service", () => {
    expect(SERVICE_WINDOW_MINUTES).toBe(60);
    const now = new Date("2026-12-09T17:00:00Z");
    const far = liveArrival({
      routeShortName: "SIM3C",
      aimedArrivalTime: "2026-12-09T14:00:00.000Z",
      expectedArrivalTime: "2026-12-09T14:00:00.000Z",
      minutesAway: SERVICE_WINDOW_MINUTES + 10,
    });
    const payload = {
      stopCode: "1",
      responseTimestamp: now.toISOString(),
      fetchedAt: now.toISOString(),
      cacheAgeSeconds: null,
      arrivals: [far],
      alerts: [],
    };
    expect(stopHasServiceWithinMinutes(payload, SERVICE_WINDOW_MINUTES, now)).toBe(
      false,
    );
    const scheduled = {
      ...far,
      trackingState: "scheduled" as const,
      minutesAway: 20,
      expectedArrivalTime: null,
      aimedArrivalTime: "2026-12-09T12:15:00.000Z",
    };
    expect(
      stopHasServiceWithinMinutes(
        { ...payload, arrivals: [scheduled] },
        SERVICE_WINDOW_MINUTES,
        now,
      ),
    ).toBe(true);
  });

  it("returns next bus iso within 24h for scheduled-only payload", () => {
    const now = new Date("2026-12-09T17:00:00Z");
    const iso = stopNextServiceIso(
      {
        stopCode: "200097",
        responseTimestamp: now.toISOString(),
        fetchedAt: now.toISOString(),
        cacheAgeSeconds: null,
        alerts: [],
        arrivals: mergeStopArrivalsWithSchedule(
          [],
          "200097",
          now.toISOString(),
          now,
        ),
      },
      undefined,
      now,
    );
    expect(iso).toBeTruthy();
  });
});

describe("gtfs timetable fixture", () => {
  it("is loaded for merge tests", () => {
    expect(gtfsTimetable.r.length).toBeGreaterThan(10);
  });
});