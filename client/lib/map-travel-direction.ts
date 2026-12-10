import {
  gtfsDirectionIdForTravelFilter,
  matchesTravelDirectionFilter,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import {
  semanticDirectionForRouteGtfs,
  type RouteTravelSemanticSource,
} from "@config/route-travel-semantic";
import { stopHasBoardableServiceForFilter } from "@config/stop-route-service";
import { isInRouteScope } from "@config/scope";
import type {
  CompactNetworkVehicle,
  NetworkMapData,
  NetworkMapLinesPayload,
} from "./types";

function stopClusterServesGtfsDirection(
  map: NetworkMapData,
  stopIds: string[],
  routes: string[],
  gtfsDirectionId: 0 | 1,
): boolean {
  for (const route of routes) {
    const meta = map.routes[route];
    if (!meta) continue;
    for (const dir of meta.directions) {
      if (dir.directionId !== gtfsDirectionId) continue;
      if (dir.stopIds.some((id) => stopIds.includes(id))) return true;
    }
  }
  return false;
}

function clusterServesSemanticDirection(
  map: NetworkMapData,
  geo: RouteTravelSemanticSource,
  stopIds: string[],
  routes: string[],
  wanted: 0 | 1,
): boolean {
  for (const route of routes) {
    for (const gtfsDir of [0, 1] as const) {
      if (!stopClusterServesGtfsDirection(map, stopIds, [route], gtfsDir)) {
        continue;
      }
      if (semanticDirectionForRouteGtfs(geo, route, gtfsDir) === wanted) {
        return true;
      }
    }
  }
  return false;
}

export function filterNetworkLineFeatures(
  lines: GeoJSON.FeatureCollection,
  filter: TravelDirectionFilter,
  geo?: RouteTravelSemanticSource,
): GeoJSON.FeatureCollection {
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) return lines;
  return {
    type: "FeatureCollection",
    features: lines.features.filter((f) => {
      const gtfsDir = Number(f.properties?.dir);
      if (gtfsDir !== 0 && gtfsDir !== 1) return false;
      const route = String(f.properties?.route ?? "");
      if (geo?.routeDirectionPatterns?.[route]) {
        return semanticDirectionForRouteGtfs(geo, route, gtfsDir) === wanted;
      }
      return gtfsDir === wanted;
    }),
  };
}

export function filterNetworkStopFeatures(
  payload: NetworkMapLinesPayload,
  map: NetworkMapData,
  filter: TravelDirectionFilter,
  geo?: RouteTravelSemanticSource,
): GeoJSON.FeatureCollection {
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) return payload.stops;
  return {
    type: "FeatureCollection",
    features: payload.stops.features.filter((f) => {
      const routes = f.properties?.routes;
      const key = f.properties?.key;
      if (typeof key !== "string" || !Array.isArray(routes)) return true;
      const stopIds = key.split("+");
      if (geo?.routeDirectionPatterns) {
        const visible = stopIds.some((id) =>
          stopHasBoardableServiceForFilter(
            id,
            filter,
            geo,
            isInRouteScope,
          ),
        );
        return (
          visible &&
          clusterServesSemanticDirection(
            map,
            geo,
            stopIds,
            routes.map(String),
            wanted,
          )
        );
      }
      return (
        stopIds.some((id) =>
          stopHasBoardableServiceForFilter(
            id,
            filter,
            geo ?? {},
            isInRouteScope,
          ),
        ) &&
        stopClusterServesGtfsDirection(
          map,
          stopIds,
          routes.map(String),
          wanted,
        )
      );
    }),
  };
}

export function filterNetworkVehicles<
  T extends Pick<CompactNetworkVehicle, "route" | "directionId">,
>(vehicles: T[], filter: TravelDirectionFilter, geo?: RouteTravelSemanticSource): T[] {
  if (filter === "all") return vehicles;
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) return vehicles;
  return vehicles.filter((v) => {
    if (
      geo?.routeDirectionPatterns?.[v.route] &&
      (v.directionId === 0 || v.directionId === 1)
    ) {
      return semanticDirectionForRouteGtfs(geo, v.route, v.directionId) === wanted;
    }
    return matchesTravelDirectionFilter(v.directionId, filter);
  });
}