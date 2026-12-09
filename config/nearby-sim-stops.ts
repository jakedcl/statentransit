import { stopEligibleForNearMe } from "./borough.ts";
import {
  ARRIVALS_NEAR_MILES,
  ARRIVALS_NEAREST_LIMIT,
  commuteDirectionLabel,
  commuteFromPosition,
} from "./arrivals.ts";
import { GTFS_DIRECTION_ID, type CommuteDirection } from "./favorites.ts";
import { haversineMeters } from "./geo.ts";
import { isInRouteScope } from "./scope.ts";
import { walkMinutesForDistance } from "./walking.ts";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data.ts";

const METERS_PER_MILE = 1609.344;

export type NearbySimStopRow = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  walkMinutes: number;
  distanceMeters: number;
  directionLabel: string;
};

/**
 * Stops served by in-scope routes. With `commute`, only stops that serve that
 * commute's GTFS direction (a stop used only by buses heading the other way
 * is excluded, so "To Manhattan" never lists a stop for Staten Island-bound buses).
 */
export function scopedSimStopIds(
  bundle: GtfsScheduleBundle,
  commute?: CommuteDirection,
): Set<string> {
  const ids = new Set<string>();
  const byRoute = bundle.routeDirectionStops ?? {};
  const wanted = commute ? String(GTFS_DIRECTION_ID[commute]) : null;
  for (const route of Object.keys(byRoute)) {
    if (!isInRouteScope(route)) continue;
    for (const [directionId, list] of Object.entries(byRoute[route] ?? {})) {
      if (wanted !== null && directionId !== wanted) continue;
      for (const stopId of list ?? []) ids.add(stopId);
    }
  }
  return ids;
}

export function findNearbySimStops(
  bundle: GtfsScheduleBundle,
  lat: number,
  lon: number,
  nearMiles: number | null = ARRIVALS_NEAR_MILES,
  limit: number = ARRIVALS_NEAREST_LIMIT,
): { commute: CommuteDirection; stops: NearbySimStopRow[] } {
  const commute = commuteFromPosition(lat, lon);
  const maxMeters =
    nearMiles === null ? Number.POSITIVE_INFINITY : nearMiles * METERS_PER_MILE;
  const results = collectSimStops(bundle, lat, lon, commute, maxMeters);
  const stops =
    nearMiles === null ? results.slice(0, Math.max(1, limit)) : results;
  return { commute, stops };
}

/** How many stops to show when nothing is within the normal Arrivals range. */
export const ARRIVALS_FALLBACK_STOP_COUNT = 3;

/**
 * Stops within the normal range, or, if there are none, the nearest few at any distance
 * (`beyondRange` is true then).
 */
export function findNearbyOrNearestSimStops(
  bundle: GtfsScheduleBundle,
  lat: number,
  lon: number,
  count: number = ARRIVALS_FALLBACK_STOP_COUNT,
): { commute: CommuteDirection; stops: NearbySimStopRow[]; beyondRange: boolean } {
  const near = findNearbySimStops(bundle, lat, lon);
  if (near.stops.length) return { ...near, beyondRange: false };
  const stops = collectSimStops(bundle, lat, lon, near.commute, Infinity).slice(
    0,
    count,
  );
  return { commute: near.commute, stops, beyondRange: stops.length > 0 };
}

function collectSimStops(
  bundle: GtfsScheduleBundle,
  lat: number,
  lon: number,
  commute: CommuteDirection,
  maxMeters: number,
): NearbySimStopRow[] {
  const directionLabel = commuteDirectionLabel(commute);
  const eligibleIds = scopedSimStopIds(bundle, commute);
  const catalog = bundle.stops ?? {};
  const results: NearbySimStopRow[] = [];

  for (const stopId of eligibleIds) {
    const stop = catalog[stopId];
    if (!stop) continue;
    if (!stopEligibleForNearMe(commute, stop.lat, stop.lon)) continue;
    const distanceMeters = haversineMeters(lat, lon, stop.lat, stop.lon);
    if (distanceMeters > maxMeters) continue;
    results.push({
      stopId,
      name: stop.name,
      lat: stop.lat,
      lon: stop.lon,
      walkMinutes: walkMinutesForDistance(distanceMeters),
      distanceMeters,
      directionLabel,
    });
  }

  results.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return results;
}