import { haversineMeters, METERS_PER_MILE } from "./geo";
import { isInRouteScope, routeListInScope } from "./scope";
import { walkMinutesForDistance } from "./walking";

export type GeoStop = { name: string; lat: number; lon: number };

export type RoutePattern = {
  patternId: string;
  stopIds: string[];
};

export type TripPlannerBundle = {
  stops?: Record<string, GeoStop>;
  routeDirectionPatterns?: Record<
    string,
    Record<string, RoutePattern[]>
  >;
  routes?: Record<string, unknown>;
};

export type TripPlanCandidate = {
  routeShortName: string;
  directionId: 0 | 1;
  patternId: string;
  boardStopId: string;
  boardStopName: string;
  boardIndex: number;
  alightStopId: string;
  alightStopName: string;
  alightIndex: number;
  stopCount: number;
  walkToMeters: number;
  walkFromMeters: number;
  walkToMinutes: number;
  walkFromMinutes: number;
  /** Rough in-vehicle time when timetable gaps are unavailable (minutes). */
  rideMinutesEstimate: number;
  /** Pattern slice for map polyline (board through alight). */
  pathStopIds: string[];
};

/** Straight-line walk × factor ≈ street distance. */
export const TRIP_WALK_STREET_FACTOR = 1.3;

export const TRIP_DEST_WALK_MAX_MILES = 0.4;
export const TRIP_DEST_WALK_RELAX_MILES = 0.6;

export const TRIP_ORIGIN_WALK_MAX_MILES = 0.5;

const RIDE_MIN_PER_STOP = 2.2;

export function streetWalkMeters(crowFliesMeters: number): number {
  return crowFliesMeters * TRIP_WALK_STREET_FACTOR;
}

export function milesToMeters(miles: number): number {
  return miles * METERS_PER_MILE;
}

export function tripPlannerRoutes(bundle: TripPlannerBundle): string[] {
  const fromPatterns = Object.keys(bundle.routeDirectionPatterns ?? {});
  const fromRoutes = Object.keys(bundle.routes ?? {});
  const merged = new Set([...fromPatterns, ...fromRoutes]);
  return routeListInScope(merged).sort();
}

function bestAlightOnPattern(
  pattern: RoutePattern,
  boardIndex: number,
  endLat: number,
  endLon: number,
  stops: Record<string, GeoStop>,
): { stopId: string; index: number; walkFromMeters: number } | null {
  let best: { stopId: string; index: number; walkFromMeters: number } | null =
    null;
  for (let i = boardIndex + 1; i < pattern.stopIds.length; i++) {
    const stopId = pattern.stopIds[i];
    const stop = stops[stopId];
    if (!stop) continue;
    const crow = haversineMeters(endLat, endLon, stop.lat, stop.lon);
    const walkFromMeters = streetWalkMeters(crow);
    if (!best || walkFromMeters < best.walkFromMeters) {
      best = { stopId, index: i, walkFromMeters };
    }
  }
  return best;
}

export function findTripPlanCandidates(
  bundle: TripPlannerBundle,
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  options?: {
    routes?: readonly string[];
    maxOriginWalkMeters?: number;
    maxDestWalkMeters?: number;
    runningRoutes?: Set<string>;
    runningByDirection?: Map<string, Set<number>>;
  },
): TripPlanCandidate[] {
  const routes = options?.routes ?? tripPlannerRoutes(bundle);
  const maxOriginWalk =
    options?.maxOriginWalkMeters ?? milesToMeters(TRIP_ORIGIN_WALK_MAX_MILES);
  const maxDestWalk =
    options?.maxDestWalkMeters ?? milesToMeters(TRIP_DEST_WALK_MAX_MILES);
  const stops = bundle.stops ?? {};
  const patternsByRoute = bundle.routeDirectionPatterns ?? {};
  const out: TripPlanCandidate[] = [];

  for (const routeShortName of routes) {
    if (!isInRouteScope(routeShortName)) continue;
    const byDir = patternsByRoute[routeShortName];
    if (!byDir) continue;
    for (const directionId of [0, 1] as const) {
      if (options?.runningByDirection) {
        const allowed = options.runningByDirection.get(routeShortName);
        if (allowed && !allowed.has(directionId)) continue;
      } else if (options?.runningRoutes && !options.runningRoutes.has(routeShortName)) {
        continue;
      }
      const patterns = byDir[String(directionId)] ?? byDir[directionId] ?? [];
      for (const pattern of patterns) {
        for (let boardIndex = 0; boardIndex < pattern.stopIds.length; boardIndex++) {
          const boardStopId = pattern.stopIds[boardIndex];
          const bStop = stops[boardStopId];
          if (!bStop) continue;
          const walkToMeters = streetWalkMeters(
            haversineMeters(startLat, startLon, bStop.lat, bStop.lon),
          );
          if (walkToMeters > maxOriginWalk) continue;

          const alight = bestAlightOnPattern(
            pattern,
            boardIndex,
            endLat,
            endLon,
            stops,
          );
          if (!alight) continue;
          if (alight.walkFromMeters > maxDestWalk) continue;

          const aStop = stops[alight.stopId]!;
          const stopSpan = alight.index - boardIndex;
          out.push({
            routeShortName,
            directionId,
            patternId: pattern.patternId,
            boardStopId,
            boardStopName: bStop.name,
            boardIndex,
            alightStopId: alight.stopId,
            alightStopName: aStop.name,
            alightIndex: alight.index,
            stopCount: stopSpan,
            walkToMeters,
            walkFromMeters: alight.walkFromMeters,
            walkToMinutes: walkMinutesForDistance(walkToMeters),
            walkFromMinutes: walkMinutesForDistance(alight.walkFromMeters),
            rideMinutesEstimate: Math.max(
              1,
              Math.round(stopSpan * RIDE_MIN_PER_STOP),
            ),
            pathStopIds: pattern.stopIds.slice(boardIndex, alight.index + 1),
          });
        }
      }
    }
  }

  return out;
}

export function relaxDestWalkIfNeeded(
  bundle: TripPlannerBundle,
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  options?: Parameters<typeof findTripPlanCandidates>[5],
): TripPlanCandidate[] {
  const strict = findTripPlanCandidates(bundle, startLat, startLon, endLat, endLon, {
    ...options,
    maxDestWalkMeters: milesToMeters(TRIP_DEST_WALK_MAX_MILES),
  });
  if (strict.length) return strict;
  return findTripPlanCandidates(bundle, startLat, startLon, endLat, endLon, {
    ...options,
    maxDestWalkMeters: milesToMeters(TRIP_DEST_WALK_RELAX_MILES),
  });
}

export function dropDominatedCandidates(
  candidates: TripPlanCandidate[],
): TripPlanCandidate[] {
  const keep: TripPlanCandidate[] = [];
  for (const row of candidates) {
    const dominated = candidates.some(
      (other) =>
        other !== row &&
        other.routeShortName === row.routeShortName &&
        other.directionId === row.directionId &&
        other.walkFromMeters <= row.walkFromMeters &&
        other.walkToMeters <= row.walkToMeters &&
        (other.walkFromMeters < row.walkFromMeters ||
          other.walkToMeters < row.walkToMeters),
    );
    if (!dominated) keep.push(row);
  }
  return keep;
}

export function rankTripCandidates(
  candidates: TripPlanCandidate[],
  waitByBoardStop: Map<string, number | null>,
): TripPlanCandidate[] {
  return [...candidates].sort((a, b) => {
    if (a.walkFromMeters !== b.walkFromMeters) {
      return a.walkFromMeters - b.walkFromMeters;
    }
    if (a.walkToMeters !== b.walkToMeters) {
      return a.walkToMeters - b.walkToMeters;
    }
    const waitA = waitByBoardStop.get(a.boardStopId);
    const waitB = waitByBoardStop.get(b.boardStopId);
    const waitScore = (w: number | null | undefined) =>
      w === null || w === undefined ? 500 : w;
    const diff = waitScore(waitA) - waitScore(waitB);
    if (diff !== 0) return diff;
    return a.routeShortName.localeCompare(b.routeShortName);
  });
}

export function pickBoardStopsForMonitoring(
  ranked: TripPlanCandidate[],
  limit = 5,
): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const row of ranked) {
    if (seen.has(row.boardStopId)) continue;
    seen.add(row.boardStopId);
    ids.push(row.boardStopId);
    if (ids.length >= limit) break;
  }
  return ids;
}

export type NearestScopedStop = {
  stopId: string;
  stopName: string;
  distanceMeters: number;
  walkMinutes: number;
  routes: string[];
};

/** Nearest in-scope stop to a point (for empty trip-plan messaging). */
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
      haversineMeters(lat, lon, stop.lat, stop.lon),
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
        distanceMeters,
        walkMinutes: walkMinutesForDistance(distanceMeters),
        routes: [...routes].sort(),
      };
    }
  }
  return best;
}