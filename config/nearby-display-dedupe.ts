import {
  arrivalIdentityKey,
  type ArrivalIdentityLike,
} from "./arrival-identity.ts";
import { isInRouteScope, sortSimRouteShortNames } from "./scope.ts";
import {
  routesAtStopForDirection,
  type RouteDirectionStops,
} from "./travel-direction-filter.ts";
import { boardStopsSource, type StopRouteServiceSource } from "./stop-route-service.ts";

export type NearbyStopLike = {
  stopId: string;
  distanceMeters: number;
};

export function routeSetKey(routes: readonly string[]): string {
  return [...routes].sort((a, b) => a.localeCompare(b)).join(",");
}

export function routeSetAtStop(
  stopId: string,
  directionId: 0 | 1,
  routeDirectionStops: RouteDirectionStops | StopRouteServiceSource,
): string[] {
  const lists: RouteDirectionStops =
    typeof routeDirectionStops === "object" &&
    routeDirectionStops !== null &&
    ("routeDirectionBoardStops" in routeDirectionStops ||
      "routeDirectionAlightStops" in routeDirectionStops ||
      "routeDirectionPatterns" in routeDirectionStops ||
      "stops" in routeDirectionStops)
      ? boardStopsSource(routeDirectionStops)
      : (routeDirectionStops as RouteDirectionStops);
  return sortSimRouteShortNames(
    routesAtStopForDirection(stopId, directionId, lists, isInRouteScope),
  );
}

/**
 * When several nearby stops serve the exact same route set on the same direction,
 * keep only the closest. Stops with a different route set, or an extra route, remain.
 */
export function dedupeNearbyStopsByRouteSet<T extends NearbyStopLike>(
  stops: T[],
  directionId: 0 | 1,
  routeDirectionStops: RouteDirectionStops | StopRouteServiceSource,
): T[] {
  const byDistance = [...stops].sort(
    (a, b) => a.distanceMeters - b.distanceMeters,
  );
  const kept: T[] = [];
  const keptSets: string[][] = [];

  for (const stop of byDistance) {
    const routes = routeSetAtStop(stop.stopId, directionId, routeDirectionStops);
    const key = routeSetKey(routes);
    if (keptSets.some((existing) => routeSetKey(existing) === key)) continue;
    kept.push(stop);
    keptSets.push(routes);
  }

  return kept;
}

export type StopArrivalLike = ArrivalIdentityLike & {
  trackingState?: string;
};

/** Closest nearby stop wins each arrival identity (trip, else vehicle, else weak key). */
export function arrivalOwnerStopIds<T extends NearbyStopLike>(
  stops: T[],
  monitoring: Partial<Record<string, { arrivals: StopArrivalLike[] } | null>>,
): Map<string, string> {
  const owners = new Map<string, string>();
  const ordered = [...stops].sort(
    (a, b) => a.distanceMeters - b.distanceMeters,
  );
  for (const stop of ordered) {
    const payload = monitoring[stop.stopId];
    if (!payload?.arrivals) continue;
    for (const a of payload.arrivals) {
      const key = arrivalIdentityKey(a);
      if (owners.has(key)) continue;
      owners.set(key, stop.stopId);
    }
  }
  return owners;
}

/** @deprecated Use {@link arrivalOwnerStopIds}. */
export const vehicleOwnerStopIds = arrivalOwnerStopIds;

export function filterArrivalsForOwners<T extends StopArrivalLike>(
  arrivals: T[],
  stopId: string,
  owners: ReadonlyMap<string, string>,
): T[] {
  return arrivals.filter((a) => {
    const owner = owners.get(arrivalIdentityKey(a));
    return owner === undefined || owner === stopId;
  });
}

/** @deprecated Use {@link filterArrivalsForOwners}. */
export const filterArrivalsForVehicleOwners = filterArrivalsForOwners;

export function filterMonitoringForDisplay<
  T extends NearbyStopLike,
  M extends { arrivals: StopArrivalLike[] },
>(
  stops: T[],
  monitoring: Partial<Record<string, M | null>>,
  directionId: 0 | 1,
  routeDirectionStops: RouteDirectionStops | StopRouteServiceSource,
): { stops: T[]; monitoring: Partial<Record<string, M | null>> } {
  const dedupedStops = dedupeNearbyStopsByRouteSet(
    stops,
    directionId,
    routeDirectionStops,
  );
  const owners = arrivalOwnerStopIds(dedupedStops, monitoring);
  const next: Partial<Record<string, M | null>> = { ...monitoring };
  for (const stop of dedupedStops) {
    const row = monitoring[stop.stopId];
    if (!row) continue;
    next[stop.stopId] = {
      ...row,
      arrivals: filterArrivalsForOwners(row.arrivals, stop.stopId, owners),
    } as M;
  }
  return { stops: dedupedStops, monitoring: next };
}