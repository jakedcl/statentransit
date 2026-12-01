import { DEFAULT_ROUTE_SHORTCUTS } from "./favorites";
import { HALF_MILE_METERS, haversineMeters } from "./geo";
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
  walkToMeters: number;
  walkFromMeters: number;
  walkToMinutes: number;
  walkFromMinutes: number;
  /** Rough in-vehicle time when timetable gaps are unavailable (minutes). */
  rideMinutesEstimate: number;
  /** Pattern slice for map polyline (board through alight). */
  pathStopIds: string[];
};

const RIDE_MIN_PER_STOP = 2.2;

export function findTripPlanCandidates(
  bundle: TripPlannerBundle,
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  options?: {
    routes?: readonly string[];
    maxWalkMeters?: number;
    runningRoutes?: Set<string>;
    runningByDirection?: Map<string, Set<number>>;
  },
): TripPlanCandidate[] {
  const routes = options?.routes ?? DEFAULT_ROUTE_SHORTCUTS;
  const maxWalk = options?.maxWalkMeters ?? HALF_MILE_METERS;
  const stops = bundle.stops ?? {};
  const patternsByRoute = bundle.routeDirectionPatterns ?? {};
  const out: TripPlanCandidate[] = [];

  for (const routeShortName of routes) {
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
        const indexed = pattern.stopIds
          .map((stopId, boardIndex) => ({ stopId, boardIndex }))
          .filter((row) => stops[row.stopId]);

        for (const board of indexed) {
          const bStop = stops[board.stopId]!;
          const walkToMeters = haversineMeters(
            startLat,
            startLon,
            bStop.lat,
            bStop.lon,
          );
          if (walkToMeters > maxWalk) continue;

          for (const alight of indexed) {
            if (alight.boardIndex <= board.boardIndex) continue;
            const aStop = stops[alight.stopId]!;
            const walkFromMeters = haversineMeters(
              endLat,
              endLon,
              aStop.lat,
              aStop.lon,
            );
            if (walkFromMeters > maxWalk) continue;

            const stopSpan = alight.boardIndex - board.boardIndex;
            out.push({
              routeShortName,
              directionId,
              patternId: pattern.patternId,
              boardStopId: board.stopId,
              boardStopName: bStop.name,
              boardIndex: board.boardIndex,
              alightStopId: alight.stopId,
              alightStopName: aStop.name,
              alightIndex: alight.boardIndex,
              walkToMeters,
              walkFromMeters,
              walkToMinutes: walkMinutesForDistance(walkToMeters),
              walkFromMinutes: walkMinutesForDistance(walkFromMeters),
              rideMinutesEstimate: Math.max(
                1,
                Math.round(stopSpan * RIDE_MIN_PER_STOP),
              ),
              pathStopIds: pattern.stopIds.slice(
                board.boardIndex,
                alight.boardIndex + 1,
              ),
            });
          }
        }
      }
    }
  }

  return out;
}

export function rankTripCandidates(
  candidates: TripPlanCandidate[],
  waitByBoardStop: Map<string, number | null>,
): TripPlanCandidate[] {
  return [...candidates].sort((a, b) => {
    const waitA = waitByBoardStop.get(a.boardStopId);
    const waitB = waitByBoardStop.get(b.boardStopId);
    const score = (c: TripPlanCandidate, wait: number | null | undefined) => {
      const walk = c.walkToMinutes + c.walkFromMinutes;
      if (wait === null || wait === undefined) return walk + 500;
      return walk + wait;
    };
    const diff = score(a, waitA) - score(b, waitB);
    if (diff !== 0) return diff;
    if (a.walkToMeters !== b.walkToMeters) return a.walkToMeters - b.walkToMeters;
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