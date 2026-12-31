import { MAX_ARRIVALS_PER_ROUTE } from "../../config/arrivals.ts";
import { dedupeArrivals, preferLiveOverScheduled } from "../../config/arrival-identity.ts";
import {
  canceledTripIds,
  mergeLiveAndScheduledArrivals,
  matchesScheduledPair,
  type MergeableLiveRow,
  type MergeableScheduleRow,
} from "../../config/arrival-merge.ts";
import {
  stopAllowsPickup,
  type StopRouteServiceSource,
} from "../../config/stop-route-service.ts";
import { isInRouteScope } from "../../config/scope.ts";
import { destinationNameForRouteDirection } from "../gtfs/route-destination.ts";
import { gtfsSchedule } from "../gtfs/schedule-data.ts";
import { gtfsTimetable } from "../gtfs/timetable-data.ts";
import {
  nextScheduledDeparturesDetailed,
  type Timetable,
} from "../gtfs/timetable.ts";
import type { ServiceAlert, StopArrival, TrackingState } from "./types.ts";

export { matchesScheduledPair };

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

function scheduleRowsForStop(
  stopId: string,
  now: Date,
): MergeableScheduleRow[] {
  const rows: MergeableScheduleRow[] = [];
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
    for (const { at, tripId, headsign } of departures) {
      if (!tripId) continue;
      rows.push({
        routeShortName,
        directionId,
        lineRef: lineRefForRoute(routeShortName),
        tripId,
        headsign:
          headsign?.trim() ||
          destinationNameForRouteDirection(routeShortName, directionId),
        aimedArrivalTime: at,
      });
    }
  }
  return rows;
}

/**
 * Merge live SIRI stop monitoring with upcoming GTFS timetable trips at `stopId`.
 */
export function mergeStopArrivalsWithSchedule(
  liveArrivals: StopArrival[],
  stopId: string,
  responseTimestamp: string,
  now: Date = new Date(responseTimestamp),
  alerts: ServiceAlert[] = [],
): StopArrival[] {
  const live = liveArrivals.filter((a) => isInRouteScope(a.routeShortName));
  const merged = mergeLiveAndScheduledArrivals(
    live as MergeableLiveRow[],
    scheduleRowsForStop(stopId, now),
    responseTimestamp,
    now,
    alerts,
  ).sort((a, b) => {
    const am = a.minutesAway ?? Infinity;
    const bm = b.minutesAway ?? Infinity;
    return am - bm || a.routeShortName.localeCompare(b.routeShortName);
  });

  const deduped = dedupeArrivals(merged, { onDuplicate: preferLiveOverScheduled });
  return capPerRoute(
    deduped.map(
      (row) =>
        ({
          ...row,
          trackingState: row.trackingState as TrackingState,
          occupancy: row.occupancy as StopArrival["occupancy"],
          schedulePunctuality:
            row.schedulePunctuality as StopArrival["schedulePunctuality"],
        }) satisfies StopArrival,
    ),
  );
}

/** Normalized trip ids the live feed marked canceled at this stop. */
export function canceledTripIdsAtStop(
  liveArrivals: StopArrival[],
  stopId: string,
  now: Date,
): string[] {
  const live = liveArrivals.filter((a) => isInRouteScope(a.routeShortName));
  return canceledTripIds(live as MergeableLiveRow[], scheduleRowsForStop(stopId, now));
}