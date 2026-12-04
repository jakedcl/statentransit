/**
 * Route-direction polylines for map bus pointer snapping ([lat, lon][] per GTFS shape).
 */
export function buildDirectionShapes(networkMap) {
  const shapes = {};
  const catalog = networkMap.shapes ?? {};
  for (const [short, route] of Object.entries(networkMap.routes ?? {})) {
    const dirs = {};
    for (const d of route.directions ?? []) {
      const ref = d.shapeRef;
      const coords = ref && catalog[ref];
      if (coords && coords.length >= 2) {
        dirs[String(d.directionId)] = coords;
      }
    }
    if (Object.keys(dirs).length > 0) {
      shapes[short] = dirs;
    }
  }
  return shapes;
}