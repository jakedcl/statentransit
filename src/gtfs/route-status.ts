import {
  DEFAULT_ROUTE_SHORTCUTS,
  GTFS_DIRECTION_ID,
  type CommuteDirection,
} from "../../config/favorites";
import { gtfsSchedule } from "./schedule-data";
import {
  computeAllRouteStatusesFromBundle,
  computeRouteStatusFromBundle,
  type RouteStatus,
} from "./route-status-core";

export type { RouteStatus };

function directionIdFor(commute?: CommuteDirection): number | undefined {
  return commute ? GTFS_DIRECTION_ID[commute] : undefined;
}

export function computeRouteStatus(
  shortName: string,
  now: Date = new Date(),
  commute?: CommuteDirection,
): RouteStatus {
  return computeRouteStatusFromBundle(
    gtfsSchedule,
    shortName,
    now,
    directionIdFor(commute),
  );
}

export function computeAllRouteStatuses(
  now: Date = new Date(),
  commute?: CommuteDirection,
): RouteStatus[] {
  return computeAllRouteStatusesFromBundle(
    gtfsSchedule,
    [...DEFAULT_ROUTE_SHORTCUTS],
    now,
    directionIdFor(commute),
  );
}