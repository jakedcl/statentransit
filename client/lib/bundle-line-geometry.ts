import type { LonLat } from "@config/line-overlaps";

const EARTH_R = 6_371_000;

/** Spacing between parallel stripes in geographic offset (meters). Tuned for z≈10–15 bundle view. */
export const BUNDLE_STRIPE_SPACING_M = 3.6;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineMeters(a: LonLat, b: LonLat): number {
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function bearingRad(a: LonLat, b: LonLat): number {
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLon = toRad(b[1] - a[1]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return Math.atan2(y, x);
}

function averageBearing(a: number, b: number): number {
  return Math.atan2(Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b));
}

function destinationMeters(lat: number, lon: number, brng: number, dist: number): LonLat {
  const δ = dist / EARTH_R;
  const φ1 = toRad(lat);
  const λ1 = toRad(lon);
  const φ2 = Math.asin(
    Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(brng),
  );
  const λ2 =
    λ1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(δ) * Math.cos(φ1),
      Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2),
    );
  return [toDeg(φ2), toDeg(λ2)];
}

function deflectionDeg(inBrng: number, outBrng: number): number {
  let d = Math.abs(toDeg(outBrng - inBrng));
  if (d > 180) d = 360 - d;
  return d;
}

/**
 * Insert points along long spans and round sharp vertices so MapLibre line layers
 * (and geographic offsets) follow bends instead of cutting corners.
 */
export function refineLineForMap(
  coords: LonLat[],
  opts: { spacingM?: number; cornerDeg?: number } = {},
): LonLat[] {
  const spacingM = opts.spacingM ?? 32;
  const cornerDeg = opts.cornerDeg ?? 22;
  if (coords.length < 2) return coords;
  const densified = densifyAlongPolyline(coords, spacingM);
  return softenCorners(densified, cornerDeg);
}

function densifyAlongPolyline(coords: LonLat[], spacingM: number): LonLat[] {
  if (coords.length < 2) return coords.slice();
  const out: LonLat[] = [coords[0]];
  let distSince = 0;
  for (let i = 1; i < coords.length; i++) {
    const segStart = coords[i - 1];
    const segEnd = coords[i];
    const segLen = haversineMeters(segStart, segEnd);
    if (segLen < 0.5) continue;
    let along = 0;
    while (distSince + (segLen - along) >= spacingM) {
      const need = spacingM - distSince;
      const t = (along + need) / segLen;
      out.push([
        segStart[0] + t * (segEnd[0] - segStart[0]),
        segStart[1] + t * (segEnd[1] - segStart[1]),
      ]);
      along += need;
      distSince = 0;
    }
    distSince += segLen - along;
    const prev = out.at(-1)!;
    if (
      haversineMeters(prev, segEnd) > 0.3 ||
      prev[0] !== segEnd[0] ||
      prev[1] !== segEnd[1]
    ) {
      out.push(segEnd);
    }
  }
  return out;
}

function softenCorners(coords: LonLat[], minDeflectionDeg: number): LonLat[] {
  if (coords.length < 3) return coords;
  const out: LonLat[] = [coords[0]];
  for (let i = 1; i < coords.length - 1; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    const c = coords[i + 1];
    const inB = bearingRad(a, b);
    const outB = bearingRad(b, c);
    const turn = deflectionDeg(inB, outB);
    if (turn < minDeflectionDeg) {
      out.push(b);
      continue;
    }
    const legIn = Math.max(12, Math.min(haversineMeters(a, b) * 0.35, 45));
    const legOut = Math.max(12, Math.min(haversineMeters(b, c) * 0.35, 45));
    const pIn = destinationMeters(b[0], b[1], inB + Math.PI, legIn);
    const pOut = destinationMeters(b[0], b[1], outB, legOut);
    out.push(pIn);
    out.push([
      (pIn[0] + b[0] + pOut[0]) / 3,
      (pIn[1] + b[1] + pOut[1]) / 3,
    ]);
    out.push(pOut);
  }
  out.push(coords.at(-1)!);
  return out;
}

/** Geographic parallel offset (positive = left of travel direction). */
export function offsetLineStringMeters(coords: LonLat[], offsetM: number): LonLat[] {
  if (coords.length < 2 || Math.abs(offsetM) < 0.01) return coords.slice();
  const out: LonLat[] = [];
  for (let i = 0; i < coords.length; i++) {
    const prev = coords[i - 1] ?? coords[i];
    const cur = coords[i];
    const next = coords[i + 1] ?? coords[i];
    let brng: number;
    if (i === 0) brng = bearingRad(cur, next);
    else if (i === coords.length - 1) brng = bearingRad(prev, cur);
    else brng = averageBearing(bearingRad(prev, cur), bearingRad(cur, next));
    out.push(destinationMeters(cur[0], cur[1], brng + Math.PI / 2, offsetM));
  }
  return out;
}