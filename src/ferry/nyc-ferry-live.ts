import { formatNamespacedStopId } from "../gtfs/agency-types";
import type { NycFerryRtSnapshot } from "./nyc-ferry-rt";

const CANCELED_TRIP = 3;
const SKIPPED_STOP = 1;
const NYCFERRY_AGENCY_ID = "nyc-ferry";

export type NycFerryLiveStop = [stopId: string, at: number, skipped?: 1];

export type NycFerryLiveTrip = {
  id: string;
  canceled?: true;
  boat?: string;
  stops: NycFerryLiveStop[];
};

export type NycFerryLivePayload = {
  at: number;
  feedAt: number | null;
  trips: NycFerryLiveTrip[] | null;
};

function stopTimeMs(stop: NycFerryRtSnapshot["tripUpdates"][number]["stops"][number]): number | null {
  const unix = stop.departureTime ?? stop.arrivalTime;
  if (unix == null || !Number.isFinite(unix)) return null;
  return unix * 1000;
}

/** Shape the cached trip-update feed for the planner. `trips: null` means the feed failed. */
export function nycFerryLivePayload(
  snapshot: NycFerryRtSnapshot | null,
  now = Date.now(),
): NycFerryLivePayload {
  if (!snapshot) return { at: now, feedAt: null, trips: null };
  const trips: NycFerryLiveTrip[] = [];
  for (const update of snapshot.tripUpdates) {
    if (!update.tripId) continue;
    const stops: NycFerryLiveStop[] = [];
    for (const stop of update.stops) {
      if (!stop.stopId) continue;
      const skipped = stop.scheduleRelationship === SKIPPED_STOP;
      const at = stopTimeMs(stop);
      if (at == null && !skipped) continue;
      const id = formatNamespacedStopId(NYCFERRY_AGENCY_ID, stop.stopId);
      if (skipped) stops.push([id, at ?? 0, 1]);
      else stops.push([id, at as number]);
    }
    const trip: NycFerryLiveTrip = { id: update.tripId, stops };
    if (update.scheduleRelationship === CANCELED_TRIP) trip.canceled = true;
    if (update.vehicleId) trip.boat = update.vehicleId;
    trips.push(trip);
  }
  const feedAt =
    snapshot.feedTimestamp != null && Number.isFinite(snapshot.feedTimestamp)
      ? snapshot.feedTimestamp * 1000
      : null;
  return { at: now, feedAt, trips };
}
