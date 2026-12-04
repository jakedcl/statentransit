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
};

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
  const stops =
    nearMiles === null ? results.slice(0, Math.max(1, limit)) : results;
  return { commute, stops };
}