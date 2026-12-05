import { haversineMeters } from "./shape-geometry.mjs";

/**
 * Open-space keep-outs where bus lines must not chord across the lawn
 * (Manhattan parks). Coords are [lat, lon].
 */
/** Interior lawns only — street ROW sits outside these rings. */
export const MANHATTAN_PARK_NO_GO = [
  {
    id: "city-hall-park",
    ring: [
      [40.71215, -74.00655],
      [40.7122, -74.00425],
      [40.71325, -74.0043],
      [40.7132, -74.00655],
    ],
  },
  {
    id: "madison-square-park",
    ring: [
      [40.74105, -73.99035],
      [40.7411, -73.98775],
      [40.74225, -73.9878],
      [40.7422, -73.9904],
    ],
  },
];

export function pointInRing(point, ring) {
  const [y, x] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i];
    const [yj, xj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function pointInAnyPark(point, parks = MANHATTAN_PARK_NO_GO) {
  return parks.some((p) => pointInRing(point, p.ring));
}

/** True when a straight chord between a and b samples inside any park polygon. */
export function chordCrossesPark(a, b, parks = MANHATTAN_PARK_NO_GO, stepM = 10) {
  const span = haversineMeters(a, b);
  const steps = Math.max(4, Math.ceil(span / stepM));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    if (pointInAnyPark(p, parks)) return true;
  }
  return false;
}

/**
 * Densify but never linearly interpolate across a park no-go:
 * when the chord would cross open space, keep the span as-is (road polyline).
 */
export function densifyPolylineAvoidParks(
  coords,
  maxMeters,
  parks = MANHATTAN_PARK_NO_GO,
) {
  if (coords.length < 2) return coords;
  const out = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    const a = out.at(-1);
    const b = coords[i];
    const d = haversineMeters(a, b);
    if (d > maxMeters && !chordCrossesPark(a, b, parks)) {
      const steps = Math.ceil(d / maxMeters);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    out.push(b);
  }
  return out;
}

export function countParkChordSegments(coords, parks = MANHATTAN_PARK_NO_GO) {
  let n = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    if (chordCrossesPark(coords[i], coords[i + 1], parks, 8)) {
      n += 1;
    }
  }
  return n;
}