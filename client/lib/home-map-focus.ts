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

/** All of Staten Island in the strip above a half-open sheet: the map before we know where you are. */
export const STATEN_ISLAND_VIEW = { lat: 40.585, lon: -74.14, zoom: 10 } as const;

/** Room on a phone's visible map strip for you and the stop, in CSS px. */
const FAR_FIT_PX = 180;
const FAR_ZOOM = { min: 9, max: 14 } as const;

/** With no stop close by, frame you and the nearest one instead of a map with no lines on it. */
export function focusOnFarStop(you: LatLon, stop: LatLon): LatLon & { zoom: number } {
  const meters = haversineMeters(you.lat, you.lon, stop.lat, stop.lon);
  const lat = (you.lat + stop.lat) / 2;
  const metersPerPixelAtZoom0 = 78271.5 * Math.cos((lat * Math.PI) / 180);
  const zoom = Math.log2((metersPerPixelAtZoom0 * FAR_FIT_PX) / Math.max(meters, 1));
  return {
    lat,
    lon: (you.lon + stop.lon) / 2,
    zoom: Math.min(FAR_ZOOM.max, Math.max(FAR_ZOOM.min, zoom)),
  };
}
