import { routeMapColor } from "../config/route-palette.ts";

function lonLat(coords) {
  return coords.map(([lat, lon]) => [
    Math.round(lon * 1e5) / 1e5,
    Math.round(lat * 1e5) / 1e5,
  ]);
}

/** Split a shape at undrawn gap segments (index i = segment i→i+1). */
export function shapeRuns(coords, gaps = []) {
  if (!gaps.length) return [coords];
  const cut = new Set(gaps);
  const runs = [];
  let cur = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    if (cut.has(i - 1)) {
      if (cur.length >= 2) runs.push(cur);
      cur = [coords[i]];
    } else {
      cur.push(coords[i]);
    }
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

/**
 * One feature per route-direction (`route`, `dir`, `color`). The client draws every
 * feature as a muted base line and re-draws the selected route on top in full color.
 */
export function buildNetworkLineGeojson(data) {
  const features = [];
  for (const [shortName, route] of Object.entries(data.routes ?? {})) {
    const color = routeMapColor(shortName);
    for (const dir of route.directions ?? []) {
      const shape = dir.shapeRef ? data.shapes?.[dir.shapeRef] : null;
      if (!shape || shape.length < 2) continue;
      const runs = shapeRuns(shape, data.shapeGaps?.[dir.shapeRef]).map(lonLat);
      if (!runs.length) continue;
      features.push({
        type: "Feature",
        properties: { route: shortName, dir: dir.directionId, color },
        geometry:
          runs.length === 1
            ? { type: "LineString", coordinates: runs[0] }
            : { type: "MultiLineString", coordinates: runs },
      });
    }
  }
  return { lines: { type: "FeatureCollection", features } };
}
