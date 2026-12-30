import { stopEligibleForNearMe } from "./borough.ts";
import {
  ARRIVALS_NEAR_MILES,
  ARRIVALS_NEAREST_LIMIT,
  arrivalsNearRadiusMeters,
  arrivalsNearSearchMaxMeters,
  commuteDirectionLabel,
  commuteFromPosition,
} from "./arrivals.ts";
import {
  commuteDirectionForTravelFilter,
  type TravelDirectionFilter,
} from "./travel-direction-filter.ts";
import type { CommuteDirection } from "./favorites.ts";
import { haversineMeters } from "./geo.ts";
import {
  nearbyStopDirectionLabel,
  semanticDirectionForRouteGtfs,
} from "./route-travel-semantic.ts";
import { isInRouteScope } from "./scope.ts";
import { walkMinutesForDistance } from "./walking.ts";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data.ts";
import { boardStopsSource } from "./stop-route-service.ts";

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
export type NearbyStopsBundle = Pick<
  GtfsScheduleBundle,
  "stops" | "routeDirectionStops" | "routeDirectionPatterns"
>;

/** Optional line filter (`lineFilterPredicate`): only stops boardable on an allowed route. */
export type NearbyRouteAllowed = ((route: string) => boolean) | undefined;

/** Direction copy for a stop card or stop page (same semantic rules as Nearby). */
export function directionLabelForSimStop(
  stopId: string,
  filter: TravelDirectionFilter,
  bundle: NearbyStopsBundle,
  stop: { lat: number; lon: number },
  /**
   * Commute leg used only when semantic direction is ambiguous.
   * Pass a `CommuteDirection`, a GPS point (inferred commute), or omit to infer from the stop.
   */
  commuteFallback?: CommuteDirection | { lat: number; lon: number },
): string {
  const commute =
    commuteFallback === undefined
      ? commuteFromPosition(stop.lat, stop.lon)
      : typeof commuteFallback === "string"
        ? commuteFallback
        : commuteFromPosition(commuteFallback.lat, commuteFallback.lon);
  return nearbyStopDirectionLabel(
    stopId,
    filter,
    bundle,
    isInRouteScope,
    commuteDirectionLabel(commute),
  );
}

export function scopedSimStopIds(
  bundle: NearbyStopsBundle,
  commute?: CommuteDirection,
  routeAllowed?: NearbyRouteAllowed,
): Set<string> {
  const ids = new Set<string>();
  const byRoute = boardStopsSource(bundle);
  const wantedSemantic =
    commute === undefined ? null : commute === "to_city" ? (0 as const) : (1 as const);
  for (const route of Object.keys(byRoute)) {
    if (!isInRouteScope(route)) continue;
    if (routeAllowed && !routeAllowed(route)) continue;
    for (const [directionId, list] of Object.entries(byRoute[route] ?? {})) {
      const gtfsDir = directionId === "1" ? 1 : (0 as const);
      if (wantedSemantic !== null) {
        const semantic = semanticDirectionForRouteGtfs(bundle, route, gtfsDir);
        if (semantic !== wantedSemantic) continue;
      }
      for (const stopId of list ?? []) ids.add(stopId);
    }
  }
  return ids;
}

export function findNearbySimStops(
  bundle: NearbyStopsBundle,
  lat: number,
  lon: number,
  nearMiles: number | null = ARRIVALS_NEAR_MILES,
  limit: number = ARRIVALS_NEAREST_LIMIT,
): { commute: CommuteDirection; stops: NearbySimStopRow[] } {
  const commute = commuteFromPosition(lat, lon);
  const maxMeters = arrivalsNearSearchMaxMeters(nearMiles);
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
  bundle: NearbyStopsBundle,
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

/** Nearby rows for the map travel-direction filter (All shows both GTFS directions). */
export function findNearbyForTravelFilter(
  bundle: NearbyStopsBundle,
  lat: number,
  lon: number,
  filter: TravelDirectionFilter,
  nearMiles: number | null = ARRIVALS_NEAR_MILES,
  nearestFallback: number = ARRIVALS_FALLBACK_STOP_COUNT,
  routeAllowed?: NearbyRouteAllowed,
): { commute: CommuteDirection; stops: NearbySimStopRow[]; beyondRange: boolean } {
  const commute = commuteFromPosition(lat, lon);
  const leg = commuteDirectionForTravelFilter(filter);
  if (leg) {
    const maxMeters = arrivalsNearSearchMaxMeters(nearMiles);
    let stops = collectSimStops(bundle, lat, lon, leg, maxMeters, filter, routeAllowed);
    if (nearMiles === null) {
      stops = stops.slice(0, nearestFallback);
      const within = collectSimStops(
        bundle,
        lat,
        lon,
        leg,
        arrivalsNearRadiusMeters(nearMiles),
        filter,
        routeAllowed,
      );
      return {
        commute: leg,
        stops,
        beyondRange: within.length === 0 && stops.length > 0,
      };
    }
    if (stops.length) {
      return { commute: leg, stops, beyondRange: false };
    }
    const fallback = collectSimStops(
      bundle,
      lat,
      lon,
      leg,
      Infinity,
      filter,
      routeAllowed,
    ).slice(
      0,
      nearestFallback,
    );
    return { commute: leg, stops: fallback, beyondRange: fallback.length > 0 };
  }

  const maxMeters = arrivalsNearSearchMaxMeters(nearMiles);
  const eligible = scopedSimStopIds(bundle, undefined, routeAllowed);
  const catalog = bundle.stops ?? {};
  const results: NearbySimStopRow[] = [];
  for (const stopId of eligible) {
    const stop = catalog[stopId];
    if (!stop) continue;
    if (
      !stopEligibleForNearMe("to_city", stop.lat, stop.lon) &&
      !stopEligibleForNearMe("from_city", stop.lat, stop.lon)
    ) {
      continue;
    }
    const distanceMeters = haversineMeters(lat, lon, stop.lat, stop.lon);
    if (distanceMeters > maxMeters) continue;
    results.push({
      stopId,
      name: stop.name,
      lat: stop.lat,
      lon: stop.lon,
      walkMinutes: walkMinutesForDistance(distanceMeters),
      distanceMeters,
      directionLabel: directionLabelForSimStop(stopId, filter, bundle, stop, {
        lat,
        lon,
      }),
    });
  }
  results.sort((a, b) => a.distanceMeters - b.distanceMeters);
  if (nearMiles === null) {
    const nearCap = arrivalsNearRadiusMeters(nearMiles);
    const within = results.filter((r) => r.distanceMeters <= nearCap);
    const stops = results.slice(0, nearestFallback);
    return {
      commute,
      stops,
      beyondRange: within.length === 0 && stops.length > 0,
    };
  }
  if (results.length) return { commute, stops: results, beyondRange: false };
  const fallback = [...eligible]
    .map((stopId) => {
      const stop = catalog[stopId];
      if (!stop) return null;
      if (
        !stopEligibleForNearMe("to_city", stop.lat, stop.lon) &&
        !stopEligibleForNearMe("from_city", stop.lat, stop.lon)
      ) {
        return null;
      }
      const distanceMeters = haversineMeters(lat, lon, stop.lat, stop.lon);
      return {
        stopId,
        name: stop.name,
        lat: stop.lat,
        lon: stop.lon,
        walkMinutes: walkMinutesForDistance(distanceMeters),
        distanceMeters,
        directionLabel: directionLabelForSimStop(stopId, filter, bundle, stop, {
          lat,
          lon,
        }),
      };
    })
    .filter((row): row is NearbySimStopRow => row != null)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, nearestFallback);
  return { commute, stops: fallback, beyondRange: fallback.length > 0 };
}

/** Wider nearby list after “Show nearest” (still capped). */
export function findNearestStopsForTravelFilter(
  bundle: NearbyStopsBundle,
  lat: number,
  lon: number,
  filter: TravelDirectionFilter,
  limit: number = ARRIVALS_NEAREST_LIMIT,
  routeAllowed?: NearbyRouteAllowed,
): { commute: CommuteDirection; stops: NearbySimStopRow[]; beyondRange: boolean } {
  return findNearbyForTravelFilter(bundle, lat, lon, filter, null, limit, routeAllowed);
}

function collectSimStops(
  bundle: NearbyStopsBundle,
  lat: number,
  lon: number,
  commute: CommuteDirection,
  maxMeters: number,
  filter: TravelDirectionFilter = "all",
  routeAllowed?: NearbyRouteAllowed,
): NearbySimStopRow[] {
  const eligibleIds = scopedSimStopIds(bundle, commute, routeAllowed);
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
      directionLabel: directionLabelForSimStop(stopId, filter, bundle, stop, commute),
    });
  }

  results.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return results;
}