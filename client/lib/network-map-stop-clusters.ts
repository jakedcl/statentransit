import { haversineMeters } from "@config/geo";
import { sortSimRouteShortNames } from "@config/scope";
import type { RouteDirectionStops } from "@config/travel-direction-filter";
import type { NetworkMapData } from "./types";

export type NetworkStopCluster = {
  key: string;
  name: string;
  lat: number;
  lon: number;
  stopIds: string[];
  routes: string[];
  dropOffOnly: boolean;
};

const MERGE_METERS = 40;

function normalizeStopName(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ")
    .replace(/\s*\/\s*/g, "/")
    .replace(/\bPARK(?=\/|$)/g, "PK");
}

function usesParkAbbreviation(name: string): boolean {
  return /\bPK(?=\s*(?:\/|$))/i.test(name.trim());
}

function stopBoardableAt(
  boardStops: RouteDirectionStops | null,
  routeShort: string,
  directionId: number,
  stopId: string,
): boolean {
  if (!boardStops) return true;
  const list =
    boardStops[routeShort]?.[String(directionId)] ??
    boardStops[routeShort]?.[directionId as unknown as string];
  return list?.includes(stopId) ?? false;
}

export function buildNetworkStopClusters(
  data: NetworkMapData,
  boardStops: RouteDirectionStops | null = null,
): NetworkStopCluster[] {
  const points: {
    id: string;
    name: string;
    lat: number;
    lon: number;
    routes: Set<string>;
    dropOffOnly: boolean;
  }[] = [];

  for (const [routeShort, route] of Object.entries(data.routes)) {
    const seenOnRoute = new Set<string>();
    for (const dir of route.directions) {
      for (const stopId of dir.stopIds) {
        if (seenOnRoute.has(stopId)) continue;
        seenOnRoute.add(stopId);
        if (!stopBoardableAt(boardStops, routeShort, dir.directionId, stopId)) {
          continue;
        }
        const row = data.stops[stopId];
        if (!row) continue;
        const [name, lat, lon] = row;
        const dropOffOnly = row.length > 3 && row[3] === 1;
        let pt = points.find((p) => p.id === stopId);
        if (!pt) {
          pt = { id: stopId, name, lat, lon, routes: new Set(), dropOffOnly };
          points.push(pt);
        }
        if (!dropOffOnly) pt.dropOffOnly = false;
        pt.routes.add(routeShort);
      }
    }
  }

  const clusters: NetworkStopCluster[] = [];

  for (const pt of points) {
    let cluster = clusters.find(
      (c) =>
        haversineMeters(c.lat, c.lon, pt.lat, pt.lon) <= MERGE_METERS &&
        normalizeStopName(c.name) === normalizeStopName(pt.name),
    );
    if (!cluster) {
      cluster = {
        key: pt.id,
        name: pt.name,
        lat: pt.lat,
        lon: pt.lon,
        stopIds: [],
        routes: [],
        dropOffOnly: pt.dropOffOnly,
      };
      clusters.push(cluster);
    }
    if (!cluster.stopIds.includes(pt.id)) {
      cluster.stopIds.push(pt.id);
    }
    if (!pt.dropOffOnly) cluster.dropOffOnly = false;
    for (const r of pt.routes) {
      if (!cluster.routes.includes(r)) cluster.routes.push(r);
    }
    if (usesParkAbbreviation(pt.name)) cluster.name = pt.name;
  }

  for (const c of clusters) {
    c.routes = sortSimRouteShortNames(c.routes);
    c.stopIds.sort();
    c.key = c.stopIds.join("+");
    let latSum = 0;
    let lonSum = 0;
    for (const id of c.stopIds) {
      const row = data.stops[id];
      if (!row) continue;
      latSum += row[1];
      lonSum += row[2];
    }
    const n = c.stopIds.length || 1;
    c.lat = latSum / n;
    c.lon = lonSum / n;
  }

  return clusters;
}

/** Resolve a GeoJSON stop `key` to a cluster (merged keys or single stop id). */
export function resolveStopClusterByKey(
  clusters: NetworkStopCluster[],
  key: string,
): NetworkStopCluster | undefined {
  for (const c of clusters) {
    if (c.key === key) return c;
  }
  for (const c of clusters) {
    if (c.stopIds.includes(key)) return c;
  }
  return undefined;
}
