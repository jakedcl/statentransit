import { haversineMeters } from "@config/geo";

/**
 * GPS drift while standing still is usually a few metres. Nearby only needs a new
 * list after a real move, otherwise every watch tick refetches live arrivals.
 */
export const NEARBY_LOCATION_MOVE_METERS = 75;

export function nearbyLocationMovedEnough(
  previous: { lat: number; lon: number } | null,
  next: { lat: number; lon: number },
  meters: number = NEARBY_LOCATION_MOVE_METERS,
): boolean {
  if (!previous) return true;
  return haversineMeters(previous.lat, previous.lon, next.lat, next.lon) >= meters;
}
