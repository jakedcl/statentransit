import {
  dedupeArrivals,
  preferLiveOverScheduled,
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
 * For each route boarding at a nearby stop on this direction, the closest stop
 * (by distance) owns every arrival row for that route at every stop.
 */
export function routeOwnerStopIds<T extends NearbyStopLike>(
  stops: T[],
  directionId: 0 | 1,
  routeDirectionStops: RouteDirectionStops | StopRouteServiceSource,
): Map<string, string> {
  const owners = new Map<string, string>();
  const ordered = [...stops].sort(
    (a, b) => a.distanceMeters - b.distanceMeters,
  );
  for (const stop of ordered) {
    for (const route of routeSetAtStop(
      stop.stopId,
      directionId,
      routeDirectionStops,
    )) {
      if (!owners.has(route)) owners.set(route, stop.stopId);
    }
  }
  return owners;
}

export function stopHasOwnedRoutes(
  stopId: string,
  directionId: 0 | 1,
  routeDirectionStops: RouteDirectionStops | StopRouteServiceSource,
  owners: ReadonlyMap<string, string>,
): boolean {
  return routeSetAtStop(stopId, directionId, routeDirectionStops).some(
    (route) => owners.get(route) === stopId,
  );
}

export type StopArrivalLike = ArrivalIdentityLike & {
  trackingState?: string;
};

export function filterArrivalsForRouteOwners<T extends StopArrivalLike>(
  arrivals: T[],
  stopId: string,
  owners: ReadonlyMap<string, string>,
): T[] {
  return arrivals.filter((a) => owners.get(a.routeShortName) === stopId);
}

function ownedRoutesAtStop(
  stopId: string,
  directionId: 0 | 1,
  routeDirectionStops: RouteDirectionStops | StopRouteServiceSource,
  owners: ReadonlyMap<string, string>,
): Set<string> {
  return new Set(
    routeSetAtStop(stopId, directionId, routeDirectionStops).filter(
      (route) => owners.get(route) === stopId,
    ),
  );
}

export function filterMonitoringForDisplay<
  T extends NearbyStopLike,
  M extends { arrivals: StopArrivalLike[] },
>(
  stops: T[],
  monitoring: Partial<Record<string, M | null>>,
  directionId: 0 | 1,
  routeDirectionStops: RouteDirectionStops | StopRouteServiceSource,
): { stops: T[]; monitoring: Partial<Record<string, M | null>> } {
  const owners = routeOwnerStopIds(stops, directionId, routeDirectionStops);
  const visibleStops = stops.filter((stop) =>
    stopHasOwnedRoutes(stop.stopId, directionId, routeDirectionStops, owners),
  );
  const next: Partial<Record<string, M | null>> = { ...monitoring };
  for (const stop of visibleStops) {
    const owned = ownedRoutesAtStop(
      stop.stopId,
      directionId,
      routeDirectionStops,
      owners,
    );
    if (!owned.size) continue;

    const collected: StopArrivalLike[] = [];
    for (const src of stops) {
      const row = monitoring[src.stopId];
      if (!row?.arrivals) continue;
      for (const arrival of row.arrivals) {
        if (owned.has(arrival.routeShortName)) collected.push(arrival);
      }
    }
    const merged = dedupeArrivals(collected, {
      onDuplicate: preferLiveOverScheduled,
    });
    const base = monitoring[stop.stopId];
    if (base) {
      next[stop.stopId] = { ...base, arrivals: merged } as M;
    } else if (merged.length > 0) {
      const template = stops
        .map((s) => monitoring[s.stopId])
        .find((row) => row != null);
      if (template) {
        next[stop.stopId] = { ...template, arrivals: merged } as M;
      }
    }
  }
  return { stops: visibleStops, monitoring: next };
}