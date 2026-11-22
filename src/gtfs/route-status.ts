import { DEFAULT_ROUTE_SHORTCUTS } from "../../config/favorites";
import { gtfsSchedule } from "./schedule-data";
import {
  computeAllRouteStatusesFromBundle,
  computeRouteStatusFromBundle,
  type RouteStatus,
} from "./route-status-core";

export type { RouteStatus };

export function computeRouteStatus(
  shortName: string,
  now: Date = new Date(),
): RouteStatus {
  return computeRouteStatusFromBundle(gtfsSchedule, shortName, now);
}

export function computeAllRouteStatuses(
  now: Date = new Date(),
): RouteStatus[] {
  return computeAllRouteStatusesFromBundle(
    gtfsSchedule,
    [...DEFAULT_ROUTE_SHORTCUTS],
    now,
  );
}