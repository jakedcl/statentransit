import { tripPlannerRoutes, type TripPlanCandidate } from "../../config/trip-planner";
import { activeServiceIdsForDate, nyParts, serviceSpanMinutes } from "./route-status-core";
import type { GtfsScheduleBundle } from "./schedule-data";

const MINUTE_MS = 60_000;
const PROBE_STEP_MINUTES = 10;
const SERVICE_LOOKAHEAD_MINUTES = 24 * 60;

function routeRunsAt(
  bundle: GtfsScheduleBundle,
  route: string,
  direction: number,
  services: Set<string>,
  minutes: number,
): boolean {
  const windows = bundle.routes[route]?.windows.filter(
    (window) => window.directionId === direction && services.has(window.serviceId),
  ) ?? [];
  const span = serviceSpanMinutes(windows);
  return span !== null && minutes >= span.first && minutes <= span.last;
}

export function runningTripDirections(
  bundle: GtfsScheduleBundle,
  now: Date,
): Map<string, Set<number>> {
  const { ymd, weekday, minutes } = nyParts(now);
  const services = activeServiceIdsForDate(bundle, ymd, weekday);
  return new Map(tripPlannerRoutes(bundle).map((route) => [
    route,
    new Set([0, 1].filter((direction) => routeRunsAt(bundle, route, direction, services, minutes))),
  ]));
}

export function findNextTripService(
  bundle: GtfsScheduleBundle,
  candidates: Pick<TripPlanCandidate, "routeShortName" | "directionId">[],
  now: Date,
): Date | null {
  const directionsByRoute = new Map<string, Set<number>>();
  for (const { routeShortName, directionId } of candidates) {
    const directions = directionsByRoute.get(routeShortName) ?? new Set<number>();
    directions.add(directionId);
    directionsByRoute.set(routeShortName, directions);
  }
  if (directionsByRoute.size === 0) return null;

  for (let offset = PROBE_STEP_MINUTES; offset <= SERVICE_LOOKAHEAD_MINUTES; offset += PROBE_STEP_MINUTES) {
    const probe = new Date(now.getTime() + offset * MINUTE_MS);
    const { ymd, weekday, minutes } = nyParts(probe);
    const services = activeServiceIdsForDate(bundle, ymd, weekday);
    for (const [route, directions] of directionsByRoute) {
      for (const direction of directions) {
        if (routeRunsAt(bundle, route, direction, services, minutes)) return probe;
      }
    }
  }
  return null;
}
