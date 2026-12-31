/**
 * Stop-page links between buses and ferries.
 * Ferry landings use the existing 0.4 mi nearby search. Bus stops use the
 * existing nearby-stop search, capped at the same distance, with no far fallback.
 */
import { haversineMeters } from "./geo.ts";
import {
  FERRY_NEAR_METERS,
  nearbyFerryLandings,
  type FerryLanding,
} from "./multimodal-hubs.ts";
import type { NearbyStopsBundle } from "./nearby-sim-stops.ts";
import { walkMinutesForDistance } from "./walking.ts";

export const ALSO_NEARBY_LIMIT = 3;

export type AlsoNearbyPlace = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  walkMinutes: number;
  distanceMeters: number;
};

/** StopView uses 0,0 while a stop is still loading. */
export function stopCoordsKnown(
  lat: number | null | undefined,
  lon: number | null | undefined,
): boolean {
  return (
    lat != null &&
    lon != null &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    !(lat === 0 && lon === 0)
  );
}

export function walkingDirectionsUrl(lat: number, lon: number): string {
  const destination = `${lat},${lon}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=walking`;
}

function placeFromFerry(landing: FerryLanding, lat: number, lon: number): AlsoNearbyPlace {
  const distanceMeters = haversineMeters(lat, lon, landing.lat, landing.lon);
  return {
    stopId: landing.stopId,
    name: landing.name,
    lat: landing.lat,
    lon: landing.lon,
    walkMinutes: walkMinutesForDistance(distanceMeters),
    distanceMeters,
  };
}

/** Ferry landings within 0.4 mi of a bus stop, closest first, at most three. */
export function ferriesNearBusStop(lat: number, lon: number): AlsoNearbyPlace[] {
  if (!stopCoordsKnown(lat, lon)) return [];
  return nearbyFerryLandings(lat, lon, FERRY_NEAR_METERS)
    .map((landing) => placeFromFerry(landing, lat, lon))
    .filter((place) => place.distanceMeters <= FERRY_NEAR_METERS)
    .slice(0, ALSO_NEARBY_LIMIT);
}

/**
 * Closest bus stops to a ferry landing, within 0.4 mi.
 * Reads the stop catalog already loaded for the stop page, including the
 * local stops beside the terminal.
 */
export function busesNearFerry(
  bundle: NearbyStopsBundle | null | undefined,
  lat: number,
  lon: number,
): AlsoNearbyPlace[] {
  if (!bundle?.stops || !stopCoordsKnown(lat, lon)) return [];
  const found: AlsoNearbyPlace[] = [];
  for (const [stopId, stop] of Object.entries(bundle.stops)) {
    if (!/^\d+$/.test(stopId)) continue;
    const distanceMeters = haversineMeters(lat, lon, stop.lat, stop.lon);
    if (distanceMeters > FERRY_NEAR_METERS) continue;
    found.push({
      stopId,
      name: stop.name,
      lat: stop.lat,
      lon: stop.lon,
      walkMinutes: walkMinutesForDistance(distanceMeters),
      distanceMeters,
    });
  }
  found.sort((a, b) => a.distanceMeters - b.distanceMeters || a.stopId.localeCompare(b.stopId));
  return found.slice(0, ALSO_NEARBY_LIMIT);
}
