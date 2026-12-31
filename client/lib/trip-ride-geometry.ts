import { haversineMeters } from "@config/geo";
import {
  NYCFERRY_AGENCY_ID,
  SIFERRY_AGENCY_ID,
} from "@config/multimodal-hubs";
import {
  longestShapeRun,
  type RouteDirectionShapes,
  type ShapeCoord,
} from "./bus-route-bearing";
import type { GtfsGeoBundle } from "./types";
export type RideGeometry = {
  routeShortName: string;
  directionId: 0 | 1;
  boardLat: number;
  boardLon: number;
  alightLat: number;
  alightLon: number;
};

/** Reject map chords that cut across open water or off-route. */
export const MAX_RIDE_SEGMENT_METERS = 1_500;
/** Ferry shapes cross open water, so their stored vertices sit farther apart. */
export const MAX_FERRY_SEGMENT_METERS = 10_000;

function cumulativeMeters(poly: ShapeCoord[]): number[] {
  const cum = [0];
  for (let i = 1; i < poly.length; i++) {
    cum.push(
      cum[i - 1] +
        haversineMeters(poly[i - 1][0], poly[i - 1][1], poly[i][0], poly[i][1]),
    );
  }
  return cum;
}

export function maxSegmentMeters(poly: ShapeCoord[]): number {
  let max = 0;
  for (let i = 1; i < poly.length; i++) {
    const d = haversineMeters(
      poly[i - 1][0],
      poly[i - 1][1],
      poly[i][0],
      poly[i][1],
    );
    if (d > max) max = d;
  }
  return max;
}

/** Meters from polyline start to the closest point on the shape (for slice endpoints). */
export function distanceAlongPolyline(
  lat: number,
  lon: number,
  poly: ShapeCoord[],
): number | null {
  if (poly.length < 2) return null;
  const cum = cumulativeMeters(poly);
  let bestDist = Infinity;
  let bestAlong = 0;
  const py = lat;
  const px = lon;
  for (let i = 0; i < poly.length - 1; i++) {
    const ay = poly[i][0];
    const ax = poly[i][1];
    const by = poly[i + 1][0];
    const bx = poly[i + 1][1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = 0;
    if (len2 > 0) {
      t = ((px - ax) * dx + (py - ay) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
    }
    const projLat = ay + t * dy;
    const projLon = ax + t * dx;
    const d = haversineMeters(py, px, projLat, projLon);
    const along = cum[i] + t * (cum[i + 1] - cum[i]);
    if (d < bestDist) {
      bestDist = d;
      bestAlong = along;
    }
  }
  return bestAlong;
}

export function resolveDirectionPolyline(
  shapes: RouteDirectionShapes | undefined,
  routeShortName: string,
  directionId: 0 | 1,
): ShapeCoord[] | null {
  if (!shapes) return null;
  const key = routeShortName.trim();
  const dir = String(directionId);
  const direct = shapes[key]?.[dir];
  if (direct && direct.length >= 2) return longestShapeRun(direct);
  const upper = shapes[key.toUpperCase()]?.[dir];
  if (upper && upper.length >= 2) return longestShapeRun(upper);
  const fold = Object.keys(shapes).find(
    (r) => r.toUpperCase() === key.toUpperCase(),
  );
  const folded = fold ? shapes[fold]?.[dir] : undefined;
  if (folded && folded.length >= 2) return longestShapeRun(folded);
  return null;
}

/** Vertices between two stops along the stored route direction shape. */
export function sliceShapeBetween(
  poly: ShapeCoord[],
  boardLat: number,
  boardLon: number,
  alightLat: number,
  alightLon: number,
  maxSegmentM = MAX_RIDE_SEGMENT_METERS,
): ShapeCoord[] {
  const safe = longestShapeRun(poly, maxSegmentM);
  const start = distanceAlongPolyline(boardLat, boardLon, safe);
  const end = distanceAlongPolyline(alightLat, alightLon, safe);
  if (start === null || end === null) return safe;
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  const cum = cumulativeMeters(safe);
  const out: ShapeCoord[] = [];
  for (let i = 0; i < safe.length; i++) {
    if (cum[i] >= lo - 2 && cum[i] <= hi + 2) out.push(safe[i]);
  }
  if (out.length < 2 || maxSegmentMeters(out) > maxSegmentM) return safe;
  return out;
}

function ferryAgencyIdForStop(stopId: string | undefined): string | null {
  if (!stopId) return null;
  if (stopId.startsWith("sif:")) return SIFERRY_AGENCY_ID;
  if (stopId.startsWith("nycf:")) return NYCFERRY_AGENCY_ID;
  return null;
}

/** Geo-bundle ferry line as [lat, lon], or null when that route has no shape. */
export function ferryShapeFromGeo(
  geo: GtfsGeoBundle | null | undefined,
  routeShortName: string,
  boardStopId: string | undefined,
): ShapeCoord[] | null {
  const agencyId = ferryAgencyIdForStop(boardStopId);
  if (!agencyId) return null;
  const lines = geo?.agencies?.[agencyId]?.lines;
  if (!lines) return null;
  const key = routeShortName.trim();
  const raw = lines[key] ?? lines[key.replace(/^nycf:/, "")] ?? lines[key.replace(/^sif:/, "")];
  if (!raw || raw.length < 2) return null;
  return raw.map(([lat, lon]) => [lat, lon]);
}

/**
 * Ferry ride polyline for the trip overlay ([lon, lat]).
 * Uses the geo-bundle boat route when it exists; otherwise a terminal-to-terminal line.
 */
export function ferryRideLineCoordinates(
  routeShortName: string,
  board: { lat: number; lon: number; stopId?: string },
  alight: { lat: number; lon: number },
  geo: GtfsGeoBundle | null | undefined,
): [number, number][] {
  const poly = ferryShapeFromGeo(geo, routeShortName, board.stopId);
  if (poly && poly.length >= 2) {
    const sliced = sliceShapeBetween(
      poly,
      board.lat,
      board.lon,
      alight.lat,
      alight.lon,
      MAX_FERRY_SEGMENT_METERS,
    );
    if (sliced.length >= 2) return sliced.map(([lat, lon]) => [lon, lat]);
  }
  return [
    [board.lon, board.lat],
    [alight.lon, alight.lat],
  ];
}

function coordsValid(option: RideGeometry): boolean {
  const { boardLat, boardLon, alightLat, alightLon } = option;
  return [boardLat, boardLon, alightLat, alightLon].every(
    (n) => typeof n === "number" && Number.isFinite(n) && n !== 0,
  );
}

/** Ride polyline for the trip overlay ([lon, lat] MapLibre order). Never a board–alight chord. */
export function tripRideLineCoordinates(
  option: RideGeometry,
  shapes: RouteDirectionShapes | undefined,
): [number, number][] {
  const poly = resolveDirectionPolyline(shapes, option.routeShortName, option.directionId);
  let latLon: ShapeCoord[] | null = null;
  if (poly && poly.length >= 2) {
    if (coordsValid(option)) {
      latLon = sliceShapeBetween(
        poly,
        option.boardLat,
        option.boardLon,
        option.alightLat,
        option.alightLon,
      );
    } else {
      latLon = poly;
    }
    if (maxSegmentMeters(latLon) > MAX_RIDE_SEGMENT_METERS) latLon = poly;
  }
  if (!latLon || latLon.length < 2) return [];
  return latLon.map(([lat, lon]) => [lon, lat]);
}