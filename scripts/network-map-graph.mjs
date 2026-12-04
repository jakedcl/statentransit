/** ~15 m grid for detecting sustained overlap between routes (must match client). */
export const SHARED_EDGE_SNAP_DEG = 0.00014;

export function roundCoordShared(n) {
  const step = SHARED_EDGE_SNAP_DEG;
  return Math.round(Number(n) / step) * step;
}

function roundKey(lat, lon, roundCoord) {
  return `${roundCoord(lat)},${roundCoord(lon)}`;
}

export function edgeKey(a, b, roundCoord) {
  const ka = roundKey(a[0], a[1], roundCoord);
  const kb = roundKey(b[0], b[1], roundCoord);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

export function parseEdgeKey(key) {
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

/** Undirected multi-route edges + per-route travel direction along canonical a→b. */
export function collectMultiRouteGraph(
  shapeCatalog,
  networkRoutes,
  roundCoord,
  { snapCoord = roundCoordShared } = {},
) {
  const edgeRoutes = new Map();
  const edgeDir = new Map();

  for (const [shortName, route] of Object.entries(networkRoutes)) {
    for (const dir of route.directions) {
      const shape = dir.shapeRef ? shapeCatalog[dir.shapeRef] : null;
      if (!shape || shape.length < 2) continue;
      for (let i = 0; i < shape.length - 1; i++) {
        const a = shape[i];
        const b = shape[i + 1];
        const key = edgeKey(a, b, snapCoord);
        const ends = parseEdgeKey(key);
        if (!ends) continue;
        const forward =
          snapCoord(a[0]) === snapCoord(ends.a[0]) &&
          snapCoord(a[1]) === snapCoord(ends.a[1]);
        const sign = forward ? 1 : -1;

        if (!edgeRoutes.has(key)) edgeRoutes.set(key, new Set());
        edgeRoutes.get(key).add(shortName);
        if (!edgeDir.has(key)) edgeDir.set(key, new Map());
        edgeDir.get(key).set(shortName, sign);
      }
    }
  }

  const multiEdges = [];
  const multiEdgeDirs = {};
  for (const [key, routes] of edgeRoutes) {
    if (routes.size < 2) continue;
    const list = [...routes].sort();
    multiEdges.push([key, list]);
    multiEdgeDirs[key] = Object.fromEntries(edgeDir.get(key));
  }
  multiEdges.sort((a, b) => a[0].localeCompare(b[0]));
  return { multiEdges, multiEdgeDirs };
}