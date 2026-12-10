import { haversineMeters } from "./shape-geometry.mjs";

const MERGE_METERS = 40;

function normalizeStopName(name) {
  return name
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ")
    .replace(/\s*\/\s*/g, "/")
    .replace(/\bPARK(?=\/|$)/g, "PK");
}

function usesParkAbbreviation(name) {
  return /\bPK(?=\s*(?:\/|$))/i.test(name.trim());
}

function stopBoardableAt(boardStops, routeShort, directionId, stopId) {
  if (!boardStops) return true;
  const list =
    boardStops[routeShort]?.[String(directionId)] ??
    boardStops[routeShort]?.[directionId];
  return list?.includes(stopId) ?? false;
}

function buildClusters(data, boardStops = null) {
  const points = [];
  for (const [routeShort, route] of Object.entries(data.routes)) {
    const seenOnRoute = new Set();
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

  const clusters = [];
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
    if (!cluster.stopIds.includes(pt.id)) cluster.stopIds.push(pt.id);
    if (!pt.dropOffOnly) cluster.dropOffOnly = false;
    for (const r of pt.routes) {
      if (!cluster.routes.includes(r)) cluster.routes.push(r);
    }
    if (usesParkAbbreviation(pt.name)) cluster.name = pt.name;
  }

  for (const c of clusters) {
    c.routes.sort();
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
    c.lat = latSum / c.stopIds.length;
    c.lon = lonSum / c.stopIds.length;
  }
  return clusters;
}

export function buildNetworkStopGeojson(data, boardStops = null) {
  const clusters = buildClusters(data, boardStops);
  const features = clusters
    .filter((c) => c.routes.length > 0)
    .map((c) => ({
    type: "Feature",
    properties: {
      key: c.key,
      dropOff: c.dropOffOnly ? 1 : 0,
      routes: c.routes,
    },
    geometry: {
      type: "Point",
      coordinates: [
        Math.round(c.lon * 1e5) / 1e5,
        Math.round(c.lat * 1e5) / 1e5,
      ],
    },
  }));
  return { type: "FeatureCollection", features };
}