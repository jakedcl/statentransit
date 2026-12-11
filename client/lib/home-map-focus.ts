import { METERS_PER_MILE, haversineMeters } from "@config/geo";

/**
 * Only a real jump re-centers the map on its own (a stale saved spot replaced by a fresh fix,
 * a long ride). GPS drift while you stand or walk must never pull the map back from where
 * you panned it.
 */
export const HOME_REFOCUS_METERS = METERS_PER_MILE;

export interface LatLon {
  lat: number;
  lon: number;
}

export function shouldFocusHomeMap(last: LatLon | null, next: LatLon): boolean {
  if (!last) return true;
  return haversineMeters(last.lat, last.lon, next.lat, next.lon) > HOME_REFOCUS_METERS;
}
