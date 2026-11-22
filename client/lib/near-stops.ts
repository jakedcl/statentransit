import type { CommuteDirection } from "@config/favorites";
import { GTFS_DIRECTION_ID } from "@config/favorites";
import { stopEligibleForNearMe } from "@config/borough";
import { haversineMeters, walkMinutesFromMeters } from "./geo";
import type { GtfsGeoBundle, NearbyStopResult } from "./types";

export function findNearestStopForRoute(
  geo: GtfsGeoBundle,
  routeShortName: string,
  commute: CommuteDirection,
  lat: number,
  lon: number,
): NearbyStopResult | null {
  const directionId = GTFS_DIRECTION_ID[commute];
  const stopIds =
    geo.routeDirectionStops[routeShortName]?.[String(directionId)] ?? [];
  let best: NearbyStopResult | null = null;
  for (const stopId of stopIds) {
    const stop = geo.stops[stopId];
    if (!stop) continue;
    if (!stopEligibleForNearMe(commute, stop.lat, stop.lon)) continue;
    const distanceMeters = haversineMeters(lat, lon, stop.lat, stop.lon);
    if (!best || distanceMeters < best.distanceMeters) {
      best = {
        routeShortName,
        stopId,
        stopName: stop.name,
        distanceMeters,
        walkMinutes: walkMinutesFromMeters(distanceMeters),
      };
    }
  }
  return best;
}

export function findNearestStopsForRoutes(
  geo: GtfsGeoBundle,
  routeShortNames: string[],
  commute: CommuteDirection,
  lat: number,
  lon: number,
): NearbyStopResult[] {
  const out: NearbyStopResult[] = [];
  for (const route of routeShortNames) {
    const hit = findNearestStopForRoute(geo, route, commute, lat, lon);
    if (hit) out.push(hit);
  }
  return out.sort((a, b) => a.distanceMeters - b.distanceMeters);
}