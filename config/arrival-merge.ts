/**
 * One trip = one arrival row. Schedule and live SIRI attach as sources; display
 * fields use live-first precedence with shared headsign formatting.
 *
 * Past scheduled-only rows: hidden once `aimedArrivalTime` is more than
 * `PAST_SCHEDULED_GRACE_MINUTES` before `now` (no live trip id match).
 * When a live row exists on the same route+direction at this stop, scheduled rows
 * whose aimed time is already in the past are dropped (late bus still running).
 */

import {
  arrivalIdentityKey,
  normalizeTripId,
  type ArrivalIdentityLike,
} from "./arrival-identity.ts";
import { canonicalHeadsign } from "./destination-label.ts";
import {
  shouldSuppressScheduledForRoute,
  type RouteAlertLike,
} from "./schedule-alert-suppress.ts";

/** Minutes after aimed time before a schedule-only row without live match is hidden. */
export const PAST_SCHEDULED_GRACE_MINUTES = 5;

const LIVE_TRACKING = new Set(["live", "stale", "not_monitored"]);
const MATCH_TOLERANCE_MS = 3 * 60_000;

export type ArrivalScheduleSource = {
  tripId: string;
  headsign: string;
  aimedArrivalTime: string;
};

export type ArrivalLiveSource = {
  tripId: string | null;
  vehicleRef: string | null;
  destinationName: string;
  expectedArrivalTime: string | null;
  aimedArrivalTime: string | null;
  minutesAway: number | null;
  distanceFromStopMeters: number | null;
  numberOfStopsAway: number | null;
  proximityText: string | null;
  occupancy: unknown;
  trackingState: string;
  vehicleRecordedAtTime: string | null;
  monitored: boolean;
  progressStatus: string[];
  schedulePunctuality: string | null;
  scheduleDeltaMinutes: number | null;
  observationAgeSeconds: number | null;
};

export type ArrivalSources = {
  schedule?: ArrivalScheduleSource;
  live?: ArrivalLiveSource;
};

export type TripArrivalCore = {
  routeShortName: string;
  directionId: 0 | 1 | null;
  lineRef: string;
  schedule?: ArrivalScheduleSource;
  live?: ArrivalLiveSource;
};

export type MergeableLiveRow = ArrivalIdentityLike & {
  lineRef: string;
  directionId?: 0 | 1 | null;
  destinationName: string;
  expectedArrivalTime: string | null;
  aimedArrivalTime: string | null;
  minutesAway: number | null;
  distanceFromStopMeters: number | null;
  numberOfStopsAway: number | null;
  proximityText: string | null;
  occupancy: unknown;
  trackingState: string;
  vehicleRecordedAtTime: string | null;
  vehicleRef: string | null;
  tripId?: string | null;
  monitored: boolean;
  progressStatus: string[];
  schedulePunctuality: string | null;
  scheduleDeltaMinutes: number | null;
  observationAgeSeconds: number | null;
};

export type MergeableScheduleRow = {
  routeShortName: string;
  directionId: 0 | 1;
  lineRef: string;
  tripId: string;
  headsign: string;
  aimedArrivalTime: string;
};

export type MergedStopArrivalRow = MergeableLiveRow & {
  sources: ArrivalSources;
};

function routeDirKey(routeShortName: string, directionId: 0 | 1 | null | undefined): string {
  return `${routeShortName}:${directionId ?? "x"}`;
}

function liveForMatching(state: string | undefined): boolean {
  return Boolean(state && LIVE_TRACKING.has(state));
}

function timesMatch(liveIso: string, schedIso: string): boolean {
  const liveBucket = minuteBucket(liveIso);
  const schedBucket = minuteBucket(schedIso);
  if (liveBucket != null && schedBucket != null && liveBucket === schedBucket) {
    return true;
  }
  const liveMs = Date.parse(liveIso);
  const schedMs = Date.parse(schedIso);
  if (!Number.isFinite(liveMs) || !Number.isFinite(schedMs)) return false;
  return Math.abs(liveMs - schedMs) <= MATCH_TOLERANCE_MS;
}

/** A canceled visit drops its timetable trip. Trip id wins; otherwise route, direction, and time. */
export function matchesCanceledSchedule(
  canceled: MergeableLiveRow,
  sched: MergeableScheduleRow,
): boolean {
  if (canceled.trackingState !== "cancelled") return false;
  if (canceled.routeShortName !== sched.routeShortName) return false;
  if (canceled.directionId != null && canceled.directionId !== sched.directionId) {
    return false;
  }
  const canceledTrip = normalizeTripId(canceled.tripId);
  if (canceledTrip) {
    return canceledTrip === normalizeTripId(sched.tripId);
  }
  return timesMatch(
    canceled.aimedArrivalTime ?? canceled.expectedArrivalTime ?? "",
    sched.aimedArrivalTime,
  );
}

export function canceledTripIds(
  liveRows: readonly MergeableLiveRow[],
  scheduleRows: readonly MergeableScheduleRow[],
): string[] {
  const ids = new Set<string>();
  for (const live of liveRows) {
    if (live.trackingState !== "cancelled") continue;
    const tripId = normalizeTripId(live.tripId);
    if (tripId) {
      ids.add(tripId);
      continue;
    }
    for (const sched of scheduleRows) {
      if (!matchesCanceledSchedule(live, sched)) continue;
      const schedTrip = normalizeTripId(sched.tripId);
      if (schedTrip) ids.add(schedTrip);
    }
  }
  return [...ids].sort();
}

function minuteBucket(iso: string): number | null {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 60_000) : null;
}

export function matchesScheduledPair(
  live: MergeableLiveRow,
  sched: MergeableScheduleRow,
): boolean {
  if (live.routeShortName !== sched.routeShortName) return false;
  if (live.directionId != null && live.directionId !== sched.directionId) return false;
  if (!liveForMatching(live.trackingState)) return false;
  const liveTrip = normalizeTripId(live.tripId);
  const schedTrip = normalizeTripId(sched.tripId);
  if (liveTrip && schedTrip && liveTrip === schedTrip) return true;
  return timesMatch(
    live.aimedArrivalTime ?? live.expectedArrivalTime ?? "",
    sched.aimedArrivalTime,
  );
}

function liveSourceFromRow(row: MergeableLiveRow): ArrivalLiveSource {
  return {
    tripId: row.tripId ?? null,
    vehicleRef: row.vehicleRef,
    destinationName: canonicalHeadsign(row.destinationName),
    expectedArrivalTime: row.expectedArrivalTime,
    aimedArrivalTime: row.aimedArrivalTime,
    minutesAway: row.minutesAway,
    distanceFromStopMeters: row.distanceFromStopMeters,
    numberOfStopsAway: row.numberOfStopsAway,
    proximityText: row.proximityText,
    occupancy: row.occupancy,
    trackingState: row.trackingState,
    vehicleRecordedAtTime: row.vehicleRecordedAtTime,
    monitored: row.monitored,
    progressStatus: row.progressStatus,
    schedulePunctuality: row.schedulePunctuality,
    scheduleDeltaMinutes: row.scheduleDeltaMinutes,
    observationAgeSeconds: row.observationAgeSeconds,
  };
}

function scheduleSourceFromRow(row: MergeableScheduleRow): ArrivalScheduleSource {
  return {
    tripId: row.tripId,
    headsign: canonicalHeadsign(row.headsign),
    aimedArrivalTime: row.aimedArrivalTime,
  };
}

export function materializeStopArrival(
  trip: TripArrivalCore,
  responseTimestamp: string,
): MergedStopArrivalRow {
  const live = trip.live;
  const sched = trip.schedule;
  const destinationName =
    live?.destinationName || sched?.headsign || trip.routeShortName;
  const trackingState = live?.trackingState ?? "scheduled";
  const aimedArrivalTime =
    live?.aimedArrivalTime ?? sched?.aimedArrivalTime ?? null;
  const expectedArrivalTime = live?.expectedArrivalTime ?? null;
  let minutesAway = live?.minutesAway ?? null;
  if (minutesAway == null && sched?.aimedArrivalTime) {
    const a = Date.parse(responseTimestamp);
    const b = Date.parse(sched.aimedArrivalTime);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      minutesAway = Math.max(0, Math.round((b - a) / 60_000));
    }
  }
  const tripId = live?.tripId ?? sched?.tripId ?? null;
  return {
    lineRef: trip.lineRef,
    routeShortName: trip.routeShortName,
    directionId: trip.directionId,
    destinationName,
    expectedArrivalTime,
    aimedArrivalTime,
    minutesAway,
    distanceFromStopMeters: live?.distanceFromStopMeters ?? null,
    numberOfStopsAway: live?.numberOfStopsAway ?? null,
    proximityText: live?.proximityText ?? null,
    occupancy: live?.occupancy ?? null,
    trackingState,
    vehicleRecordedAtTime: live?.vehicleRecordedAtTime ?? null,
    vehicleRef: live?.vehicleRef ?? null,
    tripId,
    monitored: live?.monitored ?? false,
    progressStatus: live?.progressStatus ?? [],
    schedulePunctuality: live?.schedulePunctuality ?? null,
    scheduleDeltaMinutes: live?.scheduleDeltaMinutes ?? null,
    observationAgeSeconds: live?.observationAgeSeconds ?? null,
    sources: { schedule: trip.schedule, live: trip.live },
  };
}

export function mergeLiveAndScheduledArrivals(
  liveRows: MergeableLiveRow[],
  scheduleRows: MergeableScheduleRow[],
  responseTimestamp: string,
  now: Date = new Date(responseTimestamp),
  alerts: readonly RouteAlertLike[] = [],
): MergedStopArrivalRow[] {
  const nowMs = now.getTime();
  const graceMs = PAST_SCHEDULED_GRACE_MINUTES * 60_000;
  const trips = new Map<string, TripArrivalCore>();

  // No live visits: skip trip matching and build scheduled rows directly.
  if (liveRows.length === 0) {
    for (const sched of scheduleRows) {
      if (alerts.length && shouldSuppressScheduledForRoute(alerts, sched.routeShortName)) {
        continue;
      }
      const aimedMs = Date.parse(sched.aimedArrivalTime);
      if (Number.isFinite(aimedMs) && aimedMs < nowMs - graceMs) continue;
      const key = arrivalIdentityKey({
        routeShortName: sched.routeShortName,
        directionId: sched.directionId,
        tripId: sched.tripId,
        aimedArrivalTime: sched.aimedArrivalTime,
        destinationName: sched.headsign,
        trackingState: "scheduled",
      });
      if (trips.has(key)) continue;
      trips.set(key, {
        routeShortName: sched.routeShortName,
        directionId: sched.directionId,
        lineRef: sched.lineRef,
        schedule: scheduleSourceFromRow(sched),
      });
    }
    return [...trips.values()].map((trip) => materializeStopArrival(trip, responseTimestamp));
  }

  const liveByTrip = new Map<string, MergeableLiveRow>();
  const liveRouteDirs = new Set<string>();

  for (const live of liveRows) {
    if (!liveForMatching(live.trackingState)) continue;
    liveRouteDirs.add(routeDirKey(live.routeShortName, live.directionId ?? null));
    const norm = normalizeTripId(live.tripId);
    if (norm) liveByTrip.set(norm, live);
    const key = arrivalIdentityKey(live);
    trips.set(key, {
      routeShortName: live.routeShortName,
      directionId: live.directionId ?? null,
      lineRef: live.lineRef,
      live: liveSourceFromRow(live),
    });
  }

  const canceledRows = liveRows.filter((live) => live.trackingState === "cancelled");

  for (const sched of scheduleRows) {
    if (shouldSuppressScheduledForRoute(alerts, sched.routeShortName)) continue;
    if (canceledRows.some((canceled) => matchesCanceledSchedule(canceled, sched))) {
      continue;
    }
    const norm = normalizeTripId(sched.tripId);
    const aimedMs = Date.parse(sched.aimedArrivalTime);
    const schedSource = scheduleSourceFromRow(sched);

    const matchedLive =
      (norm && liveByTrip.get(norm)) ||
      liveRows.find((live) => matchesScheduledPair(live, sched));

    if (matchedLive) {
      const key = arrivalIdentityKey(matchedLive);
      const existing = trips.get(key);
      if (existing) {
        existing.schedule = schedSource;
      } else {
        trips.set(key, {
          routeShortName: sched.routeShortName,
          directionId: sched.directionId,
          lineRef: sched.lineRef,
          live: liveSourceFromRow(matchedLive),
          schedule: schedSource,
        });
      }
      continue;
    }

    if (Number.isFinite(aimedMs) && aimedMs < nowMs - graceMs) continue;

    if (
      liveRouteDirs.has(routeDirKey(sched.routeShortName, sched.directionId)) &&
      Number.isFinite(aimedMs) &&
      aimedMs < nowMs
    ) {
      continue;
    }

    const schedIdentity: ArrivalIdentityLike = {
      routeShortName: sched.routeShortName,
      directionId: sched.directionId,
      tripId: sched.tripId,
      aimedArrivalTime: sched.aimedArrivalTime,
      destinationName: sched.headsign,
      trackingState: "scheduled",
    };
    const key = arrivalIdentityKey(schedIdentity);
    if (trips.has(key)) continue;
    trips.set(key, {
      routeShortName: sched.routeShortName,
      directionId: sched.directionId,
      lineRef: sched.lineRef,
      schedule: schedSource,
    });
  }

  return [...trips.values()].map((trip) => materializeStopArrival(trip, responseTimestamp));
}