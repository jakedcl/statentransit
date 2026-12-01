import type { CommuteDirection } from "../../config/favorites";
import { stopEligibleForNearMe } from "../../config/borough";
import { haversineMeters } from "../../config/geo";
import { walkMinutesForDistance } from "../../config/walking";
import type { GtfsScheduleBundle } from "./schedule-data";

export { haversineMeters };

export type GeoStop = {
  name: string;
  lat: number;
  lon: number;
};

export type NearestStopResult = {
  routeShortName: string;
  stopId: string;
  stopName: string;
  distanceMeters: number;
  walkMinutes: number;
};

const METERS_PER_MILE = 1609.344;

export function walkMinutesFromMeters(meters: number): number {
  return walkMinutesForDistance(meters);
}

export function formatDistanceImperial(meters: number): string {
  if (meters < 400) return `${Math.round(meters * 3.28084)} ft`;
  return `${(meters / METERS_PER_MILE).toFixed(1)} mi`;
}

export function findNearestStopForRoute(
  bundle: GtfsScheduleBundle,
  routeShortName: string,
  directionId: 0 | 1,
  lat: number,
  lon: number,
  commute?: CommuteDirection,
): NearestStopResult | null {
  const lists = bundle.routeDirectionStops?.[routeShortName];
  const stopIds = lists?.[String(directionId)] ?? lists?.[directionId];
  if (!stopIds?.length || !bundle.stops) return null;

  let best: NearestStopResult | null = null;
  for (const stopId of stopIds) {
    const stop = bundle.stops[stopId];
    if (!stop) continue;
    if (
      commute &&
      !stopEligibleForNearMe(commute, stop.lat, stop.lon)
    ) {
      continue;
    }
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
  bundle: GtfsScheduleBundle,
  routeShortNames: string[],
  directionId: 0 | 1,
  lat: number,
  lon: number,
  commute?: CommuteDirection,
): NearestStopResult[] {
  const results: NearestStopResult[] = [];
  for (const route of routeShortNames) {
    const hit = findNearestStopForRoute(
      bundle,
      route,
      directionId,
      lat,
      lon,
      commute,
    );
    if (hit) results.push(hit);
  }
  return results.sort((a, b) => a.distanceMeters - b.distanceMeters);
}