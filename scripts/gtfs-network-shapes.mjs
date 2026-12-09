/**
 * GTFS shapes.txt helpers for the network map build (trip votes + shape_id prefix).
 */

/** Route short name that owns a shape_id (longest prefix wins, e.g. SIM4C over SIM4). */
export function routeShortForShapeId(shapeId, routeShorts) {
  if (!shapeId) return null;
  let match = null;
  for (const short of routeShorts) {
    if (shapeId.startsWith(short) && (!match || short.length > match.length)) {
      match = short;
    }
  }
  return match;
}

/** Merge trip-based shape votes with shapes.txt ids that prefix-match each route. */
export function enrichBestShapeByRouteDir(bestShapeByRouteDir, shapesById, routeShorts) {
  const prefixByRoute = new Map();
  for (const [shapeId, pts] of shapesById) {
    const short = routeShortForShapeId(shapeId, routeShorts);
    if (!short) continue;
    let list = prefixByRoute.get(short);
    if (!list) {
      list = [];
      prefixByRoute.set(short, list);
    }
    list.push({ shapeId, len: pts.length });
  }
  for (const [, list] of prefixByRoute) {
    list.sort((a, b) => a.shapeId.localeCompare(b.shapeId) || b.len - a.len);
  }
  for (const short of routeShorts) {
    const prefixList = prefixByRoute.get(short) ?? [];
    for (const directionId of [0, 1]) {
      const key = `${short}:${directionId}`;
      if (bestShapeByRouteDir.has(key)) continue;
      const pick = prefixList[directionId] ?? prefixList[0];
      if (pick && pick.len >= 2) bestShapeByRouteDir.set(key, pick);
    }
  }
}

/**
 * Routes listed in GTFS but with no trips/stops yet (e.g. seasonal SIM4X) borrow the
 * base express shape (strip trailing X) so the map still draws a corridor.
 */
export function borrowExpressXRouteShapes(networkRoutes, routeShorts) {
  const borrowed = [];
  for (const short of routeShorts) {
    if (networkRoutes[short] || !short.endsWith("X")) continue;
    const base = short.slice(0, -1);
    const baseRoute = networkRoutes[base];
    if (!baseRoute?.directions?.length) continue;
    networkRoutes[short] = {
      directions: baseRoute.directions.map((d) => ({
        directionId: d.directionId,
        shapeRef: d.shapeRef,
        stopIds: [],
      })),
    };
    borrowed.push(`${short} ← ${base}`);
  }
  return borrowed;
}