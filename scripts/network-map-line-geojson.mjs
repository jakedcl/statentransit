import { routeMapColor } from "../config/route-palette.ts";

/** ~15 m — must match scripts/network-map-graph.mjs */
const SHARED_EDGE_SNAP_DEG = 0.00014;

function roundShared(n) {
  return Math.round(Number(n) / SHARED_EDGE_SNAP_DEG) * SHARED_EDGE_SNAP_DEG;
}

function roundKey(lat, lon) {
  return `${roundShared(lat)},${roundShared(lon)}`;
}

function edgeKey(a, b) {
  const ka = roundKey(a[0], a[1]);
  const kb = roundKey(b[0], b[1]);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

function parseEdgeKey(key) {
  const [ka, kb] = key.split("|");
  if (!ka || !kb) return null;
  const parse = (s) => {
    const [lat, lon] = s.split(",").map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return [lat, lon];
  };
  const a = parse(ka);
  const b = parse(kb);
  if (!a || !b) return null;
  return { a, b };
}

function shapeSegmentForEdge(data, key) {
  for (const [, route] of Object.entries(data.routes)) {
    for (const dir of route.directions) {
      const shape = dir.shapeRef ? data.shapes?.[dir.shapeRef] : null;
      if (!shape || shape.length < 2) continue;
      for (let i = 0; i < shape.length - 1; i++) {
        const a = [shape[i][0], shape[i][1]];
        const b = [shape[i + 1][0], shape[i + 1][1]];
        if (edgeKey(a, b) === key) return { a, b };
      }
    }
  }
  return null;
}

function sharedBidirectional(key, routes, data) {
  const dirs = data.multiEdgeDirs?.[key];
  if (!dirs) return false;
  let pos = false;
  let neg = false;
  for (const route of routes) {
    if (dirs[route] === 1) pos = true;
    if (dirs[route] === -1) neg = true;
  }
  return pos && neg;
}

function lonLat(coords) {
  return coords.map(([lat, lon]) => [
    Math.round(lon * 1e5) / 1e5,
    Math.round(lat * 1e5) / 1e5,
  ]);
}

/**
 * Precompute MapLibre GeoJSON (all routes visible). Each feature has `route` for filtering.
 * Chevrons: one LineString per route (full path) to keep feature count low on mobile.
 */
export function buildNetworkLineGeojson(data) {
  const lineFeatures = [];
  const sharedKeys = new Set();
  const chevronByRoute = new Map();

  const pushChevronSegment = (route, a, b) => {
    let list = chevronByRoute.get(route);
    if (!list) {
      list = [];
      chevronByRoute.set(route, list);
    }
    const last = list[list.length - 1];
    if (last && last[0] === a[0] && last[1] === a[1]) {
      list.push(b);
    } else {
      list.push(a, b);
    }
  };

  const multi = data.multiEdges ?? [];
  for (const [key, routes] of multi) {
    if (routes.length < 2) continue;
    const segment = shapeSegmentForEdge(data, key);
    const ends = segment ?? parseEdgeKey(key);
    if (!ends) continue;
    sharedKeys.add(key);
    const bidirectional = sharedBidirectional(key, routes, data);
    const n = routes.length;
    const dash = 12;
    const gap = 3;
    const cycle = n * (dash + gap);
    const segCoords = lonLat([ends.a, ends.b]);
    for (const [index, route] of routes.entries()) {
      const lead = index * (dash + gap);
      const dasharray =
        lead > 0
          ? [0, lead, dash, Math.max(gap, cycle - dash - lead)]
          : [dash, cycle - dash];
      lineFeatures.push({
        type: "Feature",
        properties: {
          kind: "shared",
          route,
          color: routeMapColor(route),
          dasharray,
          bi: bidirectional ? 1 : 0,
        },
        geometry: { type: "LineString", coordinates: segCoords },
      });
      pushChevronSegment(route, ends.a, ends.b);
    }
  }

  for (const [shortName, route] of Object.entries(data.routes)) {
    const color = routeMapColor(shortName);
    for (const dir of route.directions) {
      const shape = dir.shapeRef ? data.shapes?.[dir.shapeRef] : null;
      if (!shape || shape.length < 2) continue;
      const solidParts = [];
      let current = [];
      for (let i = 0; i < shape.length - 1; i++) {
        const a = [shape[i][0], shape[i][1]];
        const b = [shape[i + 1][0], shape[i + 1][1]];
        const key = edgeKey(a, b);
        if (sharedKeys.has(key)) {
          if (current.length >= 2) solidParts.push(lonLat(current));
          current = [b];
          continue;
        }
        if (current.length === 0) current.push(a);
        current.push(b);
        pushChevronSegment(shortName, a, b);
      }
      if (current.length >= 2) solidParts.push(lonLat(current));
      if (solidParts.length === 1) {
        lineFeatures.push({
          type: "Feature",
          properties: { kind: "solid", route: shortName, color },
          geometry: { type: "LineString", coordinates: solidParts[0] },
        });
      } else if (solidParts.length > 1) {
        lineFeatures.push({
          type: "Feature",
          properties: { kind: "solid", route: shortName, color },
          geometry: { type: "MultiLineString", coordinates: solidParts },
        });
      }
    }
  }

  const chevronFeatures = [];
  for (const [route, path] of chevronByRoute) {
    if (path.length < 2) continue;
    chevronFeatures.push({
      type: "Feature",
      properties: { route, color: routeMapColor(route) },
      geometry: {
        type: "LineString",
        coordinates: lonLat(path),
      },
    });
  }

  return {
    lines: { type: "FeatureCollection", features: lineFeatures },
    chevrons: { type: "FeatureCollection", features: chevronFeatures },
  };
}