import { haversineMeters } from "@config/geo";

/** GTFS / map shape vertex as [lat, lon]. */
export type ShapeCoord = [number, number];

export type RouteDirectionShapes = Record<
  string,
  Record<string, ShapeCoord[]>
>;

export const MAX_ROUTE_SNAP_METERS = 80;
/** Gaps larger than this are not one drivable polyline (concatenated runs, chords). */
export const MAX_SHAPE_JUMP_METERS = 1_500;

export function splitPolylineAtLongJumps(
  poly: ShapeCoord[],
  maxJumpM = MAX_SHAPE_JUMP_METERS,
): ShapeCoord[][] {
  if (poly.length < 2) return poly.length ? [poly] : [];
  const runs: ShapeCoord[][] = [];
  let run: ShapeCoord[] = [poly[0]];
  for (let i = 1; i < poly.length; i++) {
    const d = haversineMeters(
      poly[i - 1][0],
      poly[i - 1][1],
      poly[i][0],
      poly[i][1],
    );
    if (d > maxJumpM && run.length >= 1) {
      runs.push(run);
      run = [poly[i]];
    } else {
      run.push(poly[i]);
    }
  }
  if (run.length) runs.push(run);
  return runs;
}

/** Longest continuous vertex run (drops implicit chords between MultiLineString parts). */
export function longestShapeRun(
  poly: ShapeCoord[],
  maxJumpM = MAX_SHAPE_JUMP_METERS,
): ShapeCoord[] {
  const runs = splitPolylineAtLongJumps(poly, maxJumpM);
  let best = poly;
  for (const r of runs) {
    if (r.length > best.length) best = r;
  }
  return best.length >= 2 ? best : poly;
}

/** Route → direction_id → [lat, lon] polyline, from line features with `route` + `dir`. */
export function directionShapesFromLines(
  lines: GeoJSON.FeatureCollection,
): RouteDirectionShapes {
  const out: RouteDirectionShapes = {};
  for (const f of lines.features) {
    const route = f.properties?.route;
    const dir = f.properties?.dir;
    if (typeof route !== "string" || (dir !== 0 && dir !== 1)) continue;
    const g = f.geometry;
    const runs =
      g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
    const poly: ShapeCoord[] = [];
    for (const run of runs) for (const [lon, lat] of run) poly.push([lat, lon]);
    const line = longestShapeRun(poly);
    if (line.length < 2) continue;
    (out[route] ??= {})[String(dir)] = line;
  }
  return out;
}

function pointToSegmentMeters(
  p: ShapeCoord,
  a: ShapeCoord,
  b: ShapeCoord,
): number {
  const ax = a[1];
  const ay = a[0];
  const bx = b[1];
  const by = b[0];
  const px = p[1];
  const py = p[0];
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) {
    return haversineMeters(p[0], p[1], a[0], a[1]);
  }
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const projLat = ay + t * dy;
  const projLon = ax + t * dx;
  return haversineMeters(p[0], p[1], projLat, projLon);
}

export function projectPointToPolyline(
  lat: number,
  lon: number,
  poly: ShapeCoord[],
): { distanceM: number; segmentIndex: number } | null {
  if (poly.length < 2) return null;
  const p: ShapeCoord = [lat, lon];
  let bestDist = Infinity;
  let bestSeg = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    const d = pointToSegmentMeters(p, poly[i], poly[i + 1]);
    if (d < bestDist) {
      bestDist = d;
      bestSeg = i;
    }
  }
  return { distanceM: bestDist, segmentIndex: bestSeg };
}

/** Map marker rotation: 0° = north, clockwise (CSS). */
export function segmentBearingDegrees(a: ShapeCoord, b: ShapeCoord): number {
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** MTA's live bearing (0° = east, counterclockwise) as a compass heading (0° = north, clockwise). */
export function compassFromMtaBearing(bearing: number | null | undefined): number | null {
  if (bearing == null || !Number.isFinite(bearing)) return null;
  return (((90 - bearing) % 360) + 360) % 360;
}

/**
 * Bearing for the bus heading chevron: exact route + DirectionRef shape only.
 * Returns null when DirectionRef is missing, shape is missing, or snap distance > 80 m.
 */
export function pointerBearingFromRouteShape(
  lat: number,
  lon: number,
  route: string,
  directionId: 0 | 1 | null,
  shapes: RouteDirectionShapes | undefined,
): number | null {
  if (directionId == null) return null;
  const poly = shapes?.[route]?.[String(directionId)];
  if (!poly || poly.length < 2) return null;
  const proj = projectPointToPolyline(lat, lon, poly);
  if (!proj || proj.distanceM > MAX_ROUTE_SNAP_METERS) return null;
  return segmentBearingDegrees(
    poly[proj.segmentIndex],
    poly[proj.segmentIndex + 1],
  );
}