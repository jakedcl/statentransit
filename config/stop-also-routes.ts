import { isInRouteScope } from "./scope";
import {
  boardRoutesAtStopForDirection,
  dropOffRoutesAtStop,
} from "./stop-route-service";
import {
  gtfsDirectionIdForTravelFilter,
  type TravelDirectionFilter,
} from "./travel-direction-filter";
import {
  semanticDirectionForRouteGtfs,
  type RouteTravelSemanticSource,
} from "./route-travel-semantic";

/**
 * Boardable SIM lines that serve `stopId` for the current travel-direction filter but
 * are not already shown in live arrivals (`presentRoutes`).
 */
export function alsoRoutesAtStop(
  stopId: string,
  filter: TravelDirectionFilter,
  source: RouteTravelSemanticSource,
  presentRoutes: ReadonlySet<string>,
): string[] {
  const routes = new Set<string>();
  for (const gtfsDir of [0, 1] as const) {
    for (const route of boardRoutesAtStopForDirection(
      stopId,
      gtfsDir,
      source,
      isInRouteScope,
    )) {
      if (presentRoutes.has(route)) continue;
      if (filter !== "all") {
        const wanted = gtfsDirectionIdForTravelFilter(filter);
        if (wanted !== null) {
          const semantic = semanticDirectionForRouteGtfs(source, route, gtfsDir);
          if (semantic !== wanted) continue;
        }
      }
      routes.add(route);
    }
  }
  return [...routes].sort((a, b) => a.localeCompare(b));
}

/** Lines that drop off at `stopId` for the current filter and are not already listed. */
export function alsoDropOffRoutesAtStop(
  stopId: string,
  filter: TravelDirectionFilter,
  source: RouteTravelSemanticSource,
  presentRoutes: ReadonlySet<string>,
): string[] {
  return dropOffRoutesAtStop(stopId, filter, source, isInRouteScope)
    .filter((route) => !presentRoutes.has(route))
    .sort((a, b) => a.localeCompare(b));
}
