import type { RouteDirectionStops } from "./travel-direction-filter.ts";
import {
  gtfsDirectionIdForTravelFilter,
  routesAtStopForDirection,
  type TravelDirectionFilter,
} from "./travel-direction-filter.ts";
import {
  semanticDirectionForRouteGtfs,
  type RouteTravelSemanticSource,
} from "./route-travel-semantic.ts";

export type StopRouteServiceSource = RouteTravelSemanticSource;

/** Stops where riders may board per route and GTFS direction (falls back to full pattern lists). */
export function boardStopsSource(source: StopRouteServiceSource): RouteDirectionStops {
  return source.routeDirectionBoardStops ?? source.routeDirectionStops ?? {};
}

/** Stops where riders may alight per route and GTFS direction. */
export function alightStopsSource(source: StopRouteServiceSource): RouteDirectionStops {
  return (
    source.routeDirectionAlightStops ??
    source.routeDirectionStops ??
    {}
  );
}

function hasServiceCatalog(source: StopRouteServiceSource): boolean {
  return Boolean(
    source.routeDirectionBoardStops ||
      source.routeDirectionAlightStops ||
      source.routeDirectionStops,
  );
}

export function stopAllowsPickup(
  source: StopRouteServiceSource,
  stopId: string,
  routeShortName: string,
  directionId: 0 | 1,
): boolean {
  if (!hasServiceCatalog(source)) return true;
  const byRoute = boardStopsSource(source)[routeShortName];
  const list = byRoute?.[String(directionId)] ?? byRoute?.[directionId as unknown as string];
  return list?.includes(stopId) ?? false;
}

export function stopAllowsDropoff(
  source: StopRouteServiceSource,
  stopId: string,
  routeShortName: string,
  directionId: 0 | 1,
): boolean {
  if (!hasServiceCatalog(source)) return true;
  const byRoute = alightStopsSource(source)[routeShortName];
  const list = byRoute?.[String(directionId)] ?? byRoute?.[directionId as unknown as string];
  return list?.includes(stopId) ?? false;
}

export function boardRoutesAtStopForDirection(
  stopId: string,
  directionId: 0 | 1,
  source: StopRouteServiceSource,
  inScope: (route: string) => boolean,
): string[] {
  return routesAtStopForDirection(
    stopId,
    directionId,
    boardStopsSource(source),
    inScope,
  );
}

export function stopHasBoardableServiceForFilter(
  stopId: string,
  filter: TravelDirectionFilter,
  source: StopRouteServiceSource,
  inScope: (route: string) => boolean,
): boolean {
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) {
    for (const d of [0, 1] as const) {
      if (boardRoutesAtStopForDirection(stopId, d, source, inScope).length) {
        return true;
      }
    }
    return false;
  }
  if (source.routeDirectionPatterns) {
    for (const route of Object.keys(boardStopsSource(source))) {
      if (!inScope(route)) continue;
      for (const gtfsDir of [0, 1] as const) {
        if (!stopAllowsPickup(source, stopId, route, gtfsDir)) continue;
        if (semanticDirectionForRouteGtfs(source, route, gtfsDir) === wanted) {
          return true;
        }
      }
    }
    return false;
  }
  return boardRoutesAtStopForDirection(stopId, wanted, source, inScope).length > 0;
}

export function arrivalBoardableAtStop(
  arrival: {
    routeShortName: string;
    directionId?: 0 | 1 | null;
  },
  stopId: string,
  source: StopRouteServiceSource,
): boolean {
  const dir = arrival.directionId;
  if (dir !== 0 && dir !== 1) {
    for (const d of [0, 1] as const) {
      if (stopAllowsPickup(source, stopId, arrival.routeShortName, d)) return true;
    }
    return false;
  }
  return stopAllowsPickup(source, stopId, arrival.routeShortName, dir);
}