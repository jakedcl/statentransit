import { gtfsDirectionIdForTravelFilter, matchesTravelDirectionFilter, type TravelDirectionFilter } from "@config/travel-direction-filter";
import type { CompactNetworkVehicle, NetworkMapData, NetworkMapLinesPayload } from "./types";

function stopClusterServesDirection(
  map: NetworkMapData,
  stopIds: string[],
  routes: string[],
  directionId: 0 | 1,
): boolean {
  for (const route of routes) {
    const meta = map.routes[route];
    if (!meta) continue;
    for (const dir of meta.directions) {
      if (dir.directionId !== directionId) continue;
      if (dir.stopIds.some((id) => stopIds.includes(id))) return true;
    }
  }
  return false;
}

export function filterNetworkLineFeatures(
  lines: GeoJSON.FeatureCollection,
  filter: TravelDirectionFilter,
): GeoJSON.FeatureCollection {
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) return lines;
  return {
    type: "FeatureCollection",
    features: lines.features.filter((f) => {
      const dir = Number(f.properties?.dir);
      return dir === wanted;
    }),
  };
}

export function filterNetworkStopFeatures(
  payload: NetworkMapLinesPayload,
  map: NetworkMapData,
  filter: TravelDirectionFilter,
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
      return stopClusterServesDirection(map, stopIds, routes.map(String), wanted);
    }),
  };
}

export function filterNetworkVehicles<T extends Pick<CompactNetworkVehicle, "directionId">>(
  vehicles: T[],
  filter: TravelDirectionFilter,
): T[] {
  if (filter === "all") return vehicles;
  return vehicles.filter((v) => matchesTravelDirectionFilter(v.directionId, filter));
}