import { haversineMeters } from "./shape-geometry.mjs";

/** Manhattan-ish core — street snapping applies here. */
export function inManhattanCore(point) {
  const [lat, lon] = point;
  return lat > 40.699 && lat < 40.882 && lon > -74.02 && lon < -73.93;
}

function bearingDeg(a, b) {
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

function turnAngleDeg(a, b, c) {
  const b1 = bearingDeg(a, b);
  const b2 = bearingDeg(b, c);
  return Math.abs(((b1 - b2 + 540) % 360) - 180);
}

/**
 * Sparse GTFS edge likely cuts across a block face (not following a single street leg).
 */
export function rawEdgeIsBlockChord(a, b) {
  const span = haversineMeters(a, b);
  if (span < 30) return false;
  if (!inManhattanCore(a) && !inManhattanCore(b)) return false;
  return span > 55;
}

/** Macro corner shortcut on a densified shape (three consecutive points). */
export function shapeHasSharpCornerCut(shape, minLegM = 12, minTurnDeg = 55) {
  for (let i = 1; i < shape.length - 1; i++) {
    const a = shape[i - 1];
    const b = shape[i];
    const c = shape[i + 1];
    if (!inManhattanCore(b)) continue;
    const leg1 = haversineMeters(a, b);
    const leg2 = haversineMeters(b, c);
    if (leg1 < minLegM || leg2 < minLegM) continue;
    if (turnAngleDeg(a, b, c) >= minTurnDeg) return true;
  }
  return false;
}

export function shapeNeedsManhattanEdgeRematch(raw, shape) {
  for (let i = 1; i < raw.length; i++) {
    if (rawEdgeIsBlockChord(raw[i - 1], raw[i])) return true;
  }
  return shapeHasSharpCornerCut(shape);
}