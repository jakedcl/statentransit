import {
  gtfsDirectionIdForTravelFilter,
  matchesTravelDirectionFilter,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import {
  semanticDirectionForRouteGtfs,
  type RouteTravelSemanticSource,
} from "@config/route-travel-semantic";
import {
  alightStopsSource,
  stopAllowsDropoff,
  stopAllowsPickup,
  stopHasBoardableServiceForFilter,
} from "@config/stop-route-service";
import { haversineMeters } from "@config/geo";
import { isInRouteScope, sortSimRouteShortNames } from "@config/scope";
import type {
  CompactNetworkVehicle,
  NetworkMapData,
  NetworkMapLinesPayload,
} from "./types";

const DROP_OFF_MERGE_METERS = 40;

function routeServesWantedDirection(
  geo: RouteTravelSemanticSource,
  route: string,
  gtfsDir: 0 | 1,
  wanted: 0 | 1,
): boolean {
  if (geo.routeDirectionPatterns?.[route]) {
    return semanticDirectionForRouteGtfs(geo, route, gtfsDir) === wanted;
  }
  return gtfsDir === wanted;
}

function shownStopIds(stops: GeoJSON.FeatureCollection): Set<string> {
  const ids = new Set<string>();
  for (const feature of stops.features) {
    for (const id of String(feature.properties?.key ?? "").split("+")) {
      if (id) ids.add(id);
    }
  }
  return ids;
}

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

/**
 * Both ways shows boarding stops only. A chosen direction also shows that direction's
 * drop-off stops, kept on their own curb so they do not merge with the boarding stop
 * across the street.
 */
export function withDirectionDropOffs(
  stops: GeoJSON.FeatureCollection,
  map: NetworkMapData,
  geo: RouteTravelSemanticSource | null | undefined,
  filter: TravelDirectionFilter,
): GeoJSON.FeatureCollection {
  // The map file lists only stops you can board at, but flags some that another line just drops
  // off at. Here they are all boarding stops.
  const boarding = stops.features.map((f) =>
    f.properties?.dropOff === 1 ? { ...f, properties: { ...f.properties, dropOff: 0 } } : f,
  );
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null || !geo?.routeDirectionAlightStops) {
    return { ...stops, features: boarding };
  }

  const shown = shownStopIds(stops);
  const points: {
    id: string;
    name: string;
    lat: number;
    lon: number;
    routes: Set<string>;
  }[] = [];

  for (const route of Object.keys(alightStopsSource(geo))) {
    if (!isInRouteScope(route)) continue;
    for (const gtfsDir of [0, 1] as const) {
      if (!routeServesWantedDirection(geo, route, gtfsDir, wanted)) continue;
      for (const id of alightStopsSource(geo)[route]?.[String(gtfsDir)] ?? []) {
        if (shown.has(id)) continue;
        if (stopAllowsPickup(geo, id, route, gtfsDir)) continue;
        if (!stopAllowsDropoff(geo, id, route, gtfsDir)) continue;
        const row = map.stops[id];
        if (!row) continue;
        let point = points.find((p) => p.id === id);
        if (!point) {
          point = { id, name: row[0], lat: row[1], lon: row[2], routes: new Set() };
          points.push(point);
        }
        point.routes.add(route);
      }
    }
  }

  const clusters: {
    name: string;
    lat: number;
    lon: number;
    stopIds: string[];
    routes: string[];
  }[] = [];
  for (const point of points) {
    let cluster = clusters.find(
      (c) =>
        c.name === point.name &&
        haversineMeters(c.lat, c.lon, point.lat, point.lon) <= DROP_OFF_MERGE_METERS,
    );
    if (!cluster) {
      cluster = {
        name: point.name,
        lat: point.lat,
        lon: point.lon,
        stopIds: [],
        routes: [],
      };
      clusters.push(cluster);
    }
    if (!cluster.stopIds.includes(point.id)) cluster.stopIds.push(point.id);
    for (const route of point.routes) {
      if (!cluster.routes.includes(route)) cluster.routes.push(route);
    }
  }

  const features = [...boarding];
  for (const cluster of clusters) {
    cluster.stopIds.sort();
    let latSum = 0;
    let lonSum = 0;
    for (const id of cluster.stopIds) {
      const row = map.stops[id];
      if (!row) continue;
      latSum += row[1];
      lonSum += row[2];
    }
    const n = cluster.stopIds.length || 1;
    features.push({
      type: "Feature",
      properties: {
        key: cluster.stopIds.join("+"),
        dropOff: 1,
        routes: sortSimRouteShortNames(cluster.routes),
      },
      geometry: {
        type: "Point",
        coordinates: [lonSum / n, latSum / n],
      },
    });
  }
  return { type: "FeatureCollection", features };
}

/**
 * With a line open, mark that line's drop-off stops for the direction shown.
 * Both ways stays boarding-only; a chosen direction already added the drop-offs.
 */
export function withRouteDropOffs(
  stops: GeoJSON.FeatureCollection,
  map: NetworkMapData,
  geo: RouteTravelSemanticSource | null | undefined,
  route: string,
  filter: TravelDirectionFilter,
): GeoJSON.FeatureCollection {
  const directions = map.routes[route]?.directions;
  if (!geo?.routeDirectionAlightStops || !directions) return stops;
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) return stops;
  const boards = new Set<string>();
  const alights = new Set<string>();
  for (const dir of directions) {
    if (dir.directionId !== 0 && dir.directionId !== 1) continue;
    if (wanted !== null && semanticDirectionForRouteGtfs(geo, route, dir.directionId) !== wanted) {
      continue;
    }
    for (const id of dir.stopIds) {
      if (stopAllowsPickup(geo, id, route, dir.directionId)) boards.add(id);
      else if (stopAllowsDropoff(geo, id, route, dir.directionId)) alights.add(id);
    }
  }
  const missing = new Set([...alights].filter((id) => !boards.has(id)));
  const features = stops.features.map((f) => {
    const ids = String(f.properties?.key ?? "").split("+");
    const here = ids.filter((id) => missing.has(id));
    for (const id of here) missing.delete(id);
    if (!here.length || ids.some((id) => boards.has(id))) return f;
    // Other lines board here; this one only drops off.
    const routes: string[] = f.properties?.routes ?? [];
    return {
      ...f,
      properties: { ...f.properties, dropOff: 1, routes: [...new Set([...routes, route])] },
    };
  });
  for (const id of missing) {
    const row = map.stops[id];
    if (!row) continue;
    features.push({
      type: "Feature",
      properties: { key: id, dropOff: 1, routes: [route] },
      geometry: { type: "Point", coordinates: [row[2], row[1]] },
    });
  }
  return { type: "FeatureCollection", features };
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