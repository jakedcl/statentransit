import { haversineMeters } from "@config/geo";
import {
  type RouteDirectionShapes,
  type ShapeCoord,
} from "./bus-route-bearing";
import type { TripPlanOption } from "./types";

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

/** Vertices between two stops along the stored route direction shape. */
export function sliceShapeBetween(
  poly: ShapeCoord[],
  boardLat: number,
  boardLon: number,
  alightLat: number,
  alightLon: number,
): ShapeCoord[] {
  const start = distanceAlongPolyline(boardLat, boardLon, poly);
  const end = distanceAlongPolyline(alightLat, alightLon, poly);
  if (start === null || end === null) return poly;
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  const cum = cumulativeMeters(poly);
  const out: ShapeCoord[] = [];
  for (let i = 0; i < poly.length; i++) {
    if (cum[i] >= lo - 2 && cum[i] <= hi + 2) out.push(poly[i]);
  }
  if (out.length < 2) return [[boardLat, boardLon], [alightLat, alightLon]];
  out[0] = [boardLat, boardLon];
  out[out.length - 1] = [alightLat, alightLon];
  return out;
}

/** Ride polyline for the trip overlay ([lon, lat] MapLibre order). */
export function tripRideLineCoordinates(
  option: Pick<
    TripPlanOption,
    | "routeShortName"
    | "directionId"
    | "boardLat"
    | "boardLon"
    | "alightLat"
    | "alightLon"
    | "pathCoords"
  >,
  shapes: RouteDirectionShapes | undefined,
): [number, number][] {
  const poly = shapes?.[option.routeShortName]?.[String(option.directionId)];
  const latLon =
    poly && poly.length >= 2
      ? sliceShapeBetween(
          poly,
          option.boardLat,
          option.boardLon,
          option.alightLat,
          option.alightLon,
        )
      : option.pathCoords.length >= 2
        ? option.pathCoords.map((p) => [p.lat, p.lon] as ShapeCoord)
        : ([
            [option.boardLat, option.boardLon],
            [option.alightLat, option.alightLon],
          ] as ShapeCoord[]);
  return latLon.map(([lat, lon]) => [lon, lat]);
}