import type { Point } from "./types.ts";

export type { Point };

/** Straight-line meters. Same approximation jctransit uses. */
export function meters(a: Point, b: Point): number {
  const lat = (b.lat - a.lat) * 111_320;
  const lon = (b.lon - a.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(lat, lon);
}
