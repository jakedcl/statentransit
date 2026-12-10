import { MAX_ARRIVALS_PER_ROUTE } from "../../config/arrivals.ts";
import {
  arrivalIdentityKey,
  dedupeArrivals,
  normalizeTripId,
  preferLiveOverScheduled,
} from "../../config/arrival-identity.ts";
import {
  stopAllowsPickup,
  type StopRouteServiceSource,
} from "../../config/stop-route-service.ts";
import { isInRouteScope } from "../../config/scope.ts";
import { gtfsSchedule } from "../gtfs/schedule-data.ts";
import { destinationNameForRouteDirection } from "../gtfs/route-destination.ts";
import { gtfsTimetable } from "../gtfs/timetable-data.ts";
import {
  nextScheduledDeparturesDetailed,
  type Timetable,
} from "../gtfs/timetable.ts";
import type { StopArrival, TrackingState } from "./types.ts";

const MATCH_TOLERANCE_MS = 3 * 60_000;
const SCHEDULED_FETCH_PER_ROUTE = MAX_ARRIVALS_PER_ROUTE + 4;

const SERVICE_SOURCE: StopRouteServiceSource = {
  routeDirectionBoardStops: gtfsSchedule.routeDirectionBoardStops,
  routeDirectionAlightStops: gtfsSchedule.routeDirectionAlightStops,
  routeDirectionStops: gtfsSchedule.routeDirectionStops,
  routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns,
};

function lineRefForRoute(routeShortName: string): string {
  return `MTA NYCT_${routeShortName}`;
}

function minutesBetween(nowIso: string, targetIso: string): number | null {
  const a = Date.parse(nowIso);
  const b = Date.parse(targetIso);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 60_000));
}

function aimedMs(arrival: StopArrival): number | null {
  const iso = arrival.aimedArrivalTime ?? arrival.expectedArrivalTime;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function minuteBucket(iso: string): number | null {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 60_000) : null;
}

function liveForMatching(arrival: StopArrival): boolean {
  const state = arrival.trackingState;
  return (
    state === "live" ||
    state === "stale" ||
    state === "not_monitored"
  );
}

export function matchesScheduledPair(
  live: StopArrival,
  routeShortName: string,
  directionId: 0 | 1,
  scheduledIso: string,
  scheduledTripId?: string | null,
): boolean {
  if (live.routeShortName !== routeShortName) return false;
  if (live.directionId != null && live.directionId !== directionId) return false;
  if (!liveForMatching(live)) return false;
  const liveTrip = normalizeTripId(live.tripId);
  const schedTrip = normalizeTripId(scheduledTripId);
  if (liveTrip && schedTrip && liveTrip === schedTrip) return true;
  const liveBucket = minuteBucket(
    live.aimedArrivalTime ?? live.expectedArrivalTime ?? "",
  );
  const schedBucket = minuteBucket(scheduledIso);
  if (liveBucket != null && schedBucket != null && liveBucket === schedBucket) {
    return true;
  }
  const liveMs = aimedMs(live);
  const schedMs = Date.parse(scheduledIso);
  if (liveMs == null || !Number.isFinite(schedMs)) return false;
  return Math.abs(liveMs - schedMs) <= MATCH_TOLERANCE_MS;
}

function scheduledArrival(
  routeShortName: string,
  directionId: 0 | 1,
  aimedIso: string,
  tripId: string | null,
  responseTimestamp: string,
): StopArrival {
  const minutesAway = minutesBetween(responseTimestamp, aimedIso);
  return {
    lineRef: lineRefForRoute(routeShortName),
    routeShortName,
    directionId,
    destinationName: destinationNameForRouteDirection(routeShortName, directionId),
    expectedArrivalTime: null,
    aimedArrivalTime: aimedIso,
    minutesAway,
    distanceFromStopMeters: null,
    numberOfStopsAway: null,
    proximityText: null,
    occupancy: null,
    trackingState: "scheduled" satisfies TrackingState,
    vehicleRecordedAtTime: null,
    vehicleRef: null,
    tripId,
    monitored: false,
    progressStatus: [],
    schedulePunctuality: null,
    scheduleDeltaMinutes: null,
    observationAgeSeconds: null,
  };
}

function routeDirectionsAtStop(timetable: Timetable, stopId: string): Array<{
  routeShortName: string;
  directionId: 0 | 1;
}> {
  const entries = timetable.t[stopId];
  if (!entries?.length) return [];
  const out: Array<{ routeShortName: string; directionId: 0 | 1 }> = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const rd = entry[0]!;
    const routeIdx = rd >> 1;
    const directionId = (rd & 1) as 0 | 1;
    const routeShortName = timetable.r[routeIdx];
    if (!routeShortName || !isInRouteScope(routeShortName)) continue;
    const key = `${routeShortName}:${directionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ routeShortName, directionId });
  }
  return out;
}

function capPerRoute(arrivals: StopArrival[]): StopArrival[] {
  const counts = new Map<string, number>();
  const out: StopArrival[] = [];
  for (const arrival of arrivals) {
    const n = counts.get(arrival.routeShortName) ?? 0;
    if (n >= MAX_ARRIVALS_PER_ROUTE) continue;
    counts.set(arrival.routeShortName, n + 1);
    out.push(arrival);
  }
  return out;
}

function liveConsumesScheduled(
  live: StopArrival[],
  routeShortName: string,
  directionId: 0 | 1,
  at: string,
  tripId: string | null,
  liveTripKeys: Set<string>,
): boolean {
  const norm = normalizeTripId(tripId);
  if (norm) {
    for (const row of live) {
      if (!liveForMatching(row)) continue;
      if (normalizeTripId(row.tripId) === norm) return true;
    }
  }
  const bucket = minuteBucket(at);
  if (
    bucket != null &&
    (liveTripKeys.has(`${routeShortName}:${directionId}:${bucket}`) ||
      liveTripKeys.has(`${routeShortName}:any:${bucket}`))
  ) {
    return true;
  }
  return live.some((row) =>
    matchesScheduledPair(row, routeShortName, directionId, at, tripId),
  );
}

/**
 * Merge live SIRI stop monitoring with upcoming GTFS timetable trips at `stopId`.
 * Live rows win over scheduled duplicates; unmatched timetable rows use trackingState `scheduled`.
 */
export function mergeStopArrivalsWithSchedule(
  liveArrivals: StopArrival[],
  stopId: string,
  responseTimestamp: string,
  now: Date = new Date(responseTimestamp),
): StopArrival[] {
  const live = liveArrivals.filter((a) => isInRouteScope(a.routeShortName));
  const liveTripKeys = new Set<string>();
  const liveIdentityKeys = new Set<string>();
  for (const row of live) {
    if (liveForMatching(row)) {
      liveIdentityKeys.add(arrivalIdentityKey(row));
      const bucket = minuteBucket(
        row.aimedArrivalTime ?? row.expectedArrivalTime ?? "",
      );
      if (bucket != null) {
        const dir = row.directionId ?? "any";
        liveTripKeys.add(`${row.routeShortName}:${dir}:${bucket}`);
      }
    }
  }
  const scheduledCandidates: StopArrival[] = [];

  for (const { routeShortName, directionId } of routeDirectionsAtStop(
    gtfsTimetable,
    stopId,
  )) {
    if (!stopAllowsPickup(SERVICE_SOURCE, stopId, routeShortName, directionId)) {
      continue;
    }
    const departures = nextScheduledDeparturesDetailed(
      gtfsTimetable,
      stopId,
      routeShortName,
      directionId,
      now,
      SCHEDULED_FETCH_PER_ROUTE,
    );
    for (const { at, tripId } of departures) {
      if (
        liveConsumesScheduled(
          live,
          routeShortName,
          directionId,
          at,
          tripId,
          liveTripKeys,
        )
      ) {
        continue;
      }
      const candidate = scheduledArrival(
        routeShortName,
        directionId,
        at,
        tripId,
        responseTimestamp,
      );
      if (liveIdentityKeys.has(arrivalIdentityKey(candidate))) continue;
      scheduledCandidates.push(candidate);
    }
  }

  const merged = dedupeArrivals(
    [...live, ...scheduledCandidates].sort((a, b) => {
      const am = a.minutesAway ?? Infinity;
      const bm = b.minutesAway ?? Infinity;
      return am - bm || a.routeShortName.localeCompare(b.routeShortName);
    }),
    { onDuplicate: preferLiveOverScheduled },
  );

  return capPerRoute(merged);
}