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

export type StopArrivalLike = {
  vehicleRef?: string | null;
  trackingState?: string;
};

/** First nearby stop (by distance) wins each live `vehicleRef`. */
export function vehicleOwnerStopIds<T extends NearbyStopLike>(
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
      if (a.trackingState !== "live") continue;
      const id = a.vehicleRef?.trim();
      if (!id || owners.has(id)) continue;
      owners.set(id, stop.stopId);
    }
  }
  return owners;
}

export function filterArrivalsForVehicleOwners<T extends StopArrivalLike>(
  arrivals: T[],
  stopId: string,
  owners: ReadonlyMap<string, string>,
): T[] {
  return arrivals.filter((a) => {
    const id = a.vehicleRef?.trim();
    if (!id || a.trackingState !== "live") return true;
    const owner = owners.get(id);
    return owner === undefined || owner === stopId;
  });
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
  const dedupedStops = dedupeNearbyStopsByRouteSet(
    stops,
    directionId,
    routeDirectionStops,
  );
  const owners = vehicleOwnerStopIds(dedupedStops, monitoring);
  const next: Partial<Record<string, M | null>> = { ...monitoring };
  for (const stop of dedupedStops) {
    const row = monitoring[stop.stopId];
    if (!row) continue;
    next[stop.stopId] = {
      ...row,
      arrivals: filterArrivalsForVehicleOwners(
        row.arrivals,
        stop.stopId,
        owners,
      ),
    } as M;
  }
  return { stops: dedupedStops, monitoring: next };
}