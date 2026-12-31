import { isInRouteScope, sortSimRouteShortNames } from "./scope.ts";
import { walkMinutesForDistance } from "./walking.ts";
import { meters } from "../shared/planner/geo.ts";

export type GeoStop = { name: string; lat: number; lon: number };

export type TripPlannerBundle = {
  stops?: Record<string, GeoStop>;
  routeDirectionPatterns?: Record<
    string,
    Record<string, Array<{ patternId: string; stopIds: string[] }>>
  >;
};

/** Straight-line walk × factor ≈ street distance. */
export const TRIP_WALK_STREET_FACTOR = 1.3;

export function streetWalkMeters(crowFliesMeters: number): number {
  return crowFliesMeters * TRIP_WALK_STREET_FACTOR;
}

export type NearestScopedStop = {
  stopId: string;
  stopName: string;
  lat: number;
  lon: number;
  distanceMeters: number;
  walkMinutes: number;
  routes: string[];
};

/** Nearest in-scope stop to a point (landmark walking-distance checks). */
export function findNearestScopedStopToPoint(
  bundle: TripPlannerBundle,
  lat: number,
  lon: number,
): NearestScopedStop | null {
  const stops = bundle.stops ?? {};
  const patterns = bundle.routeDirectionPatterns ?? {};
  const routesAtStop = new Map<string, Set<string>>();

  for (const [route, byDir] of Object.entries(patterns)) {
    if (!isInRouteScope(route)) continue;
    for (const list of Object.values(byDir)) {
      for (const pattern of list) {
        for (const stopId of pattern.stopIds) {
          const set = routesAtStop.get(stopId) ?? new Set();
          set.add(route);
          routesAtStop.set(stopId, set);
        }
      }
    }
  }

  let best: NearestScopedStop | null = null;
  for (const [stopId, routes] of routesAtStop) {
    const stop = stops[stopId];
    if (!stop) continue;
    const distanceMeters = streetWalkMeters(
      meters({ lat, lon }, { lat: stop.lat, lon: stop.lon }),
    );
    if (
      !best ||
      distanceMeters < best.distanceMeters ||
      (distanceMeters === best.distanceMeters &&
        stopId.localeCompare(best.stopId) < 0)
    ) {
      best = {
        stopId,
        stopName: stop.name,
        lat: stop.lat,
        lon: stop.lon,
        distanceMeters,
        walkMinutes: walkMinutesForDistance(distanceMeters),
        routes: sortSimRouteShortNames([...routes]),
      };
    }
  }
  return best;
}

/** Max walk (m) used when validating landmark coordinates against SIM stops. */
export function landmarkMaxWalkMeters(): number {
  // Same relaxed origin radius the old planner used for empty-plan copy.
  return 0.75 * 1609.344;
}
