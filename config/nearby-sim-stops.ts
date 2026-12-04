import { stopEligibleForNearMe } from "./borough";
import {
  ARRIVALS_NEAR_MILES,
  ARRIVALS_NEAREST_LIMIT,
  commuteDirectionLabel,
  commuteFromPosition,
} from "./arrivals";
import type { CommuteDirection } from "./favorites";
import { haversineMeters } from "./geo";
import { isInRouteScope } from "./scope";
import { walkMinutesForDistance } from "./walking";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";

const METERS_PER_MILE = 1609.344;

export type NearbySimStopRow = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  walkMinutes: number;
  distanceMeters: number;
  directionLabel: string;
  /** Other MTA stop ids at the same curb (MTA splits one sign into several ids). */
  mergedStopIds?: string[];
};

/** Stops this close together are one physical stop for the rider. */
export const SAME_CURB_METERS = 40;

export function scopedSimStopIds(bundle: GtfsScheduleBundle): Set<string> {
  const ids = new Set<string>();
  const byRoute = bundle.routeDirectionStops ?? {};
  for (const route of Object.keys(byRoute)) {
    if (!isInRouteScope(route)) continue;
    for (const list of Object.values(byRoute[route] ?? {})) {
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
  const eligibleIds = scopedSimStopIds(bundle);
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
  return mergeSameCurbStops(results);
}

/**
 * MTA often gives one curb several stop ids, one per route group (e.g. Broadway at
 * Worth/Thomas St: 404208 SIM1/3C/4…, 905216 SIM33C, 400163 SIM34). Fold each into the
 * nearest one so the rider sees one card with every line.
 */
export function mergeSameCurbStops(
  sorted: NearbySimStopRow[],
  meters: number = SAME_CURB_METERS,
): NearbySimStopRow[] {
  const out: NearbySimStopRow[] = [];
  for (const row of sorted) {
    const host = out.find(
      (o) => haversineMeters(o.lat, o.lon, row.lat, row.lon) <= meters,
    );
    if (host) {
      host.mergedStopIds = [...(host.mergedStopIds ?? []), row.stopId];
    } else {
      out.push({ ...row });
    }
  }
  return out;
}