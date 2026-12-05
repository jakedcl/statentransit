const EARTH_R = 6_371_000;

export function haversineMeters(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pointToSegmentMeters(p, a, b) {
  const ax = a[1];
  const ay = a[0];
  const bx = b[1];
  const by = b[0];
  const px = p[1];
  const py = p[0];
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return haversineMeters(p, a);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const proj = [ay + t * dy, ax + t * dx];
  return haversineMeters(p, proj);
}

export function maxSegmentMeters(coords) {
  let max = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    max = Math.max(max, haversineMeters(coords[i], coords[i + 1]));
  }
  return max;
}

export function maxDeviationFromRaw(output, raw) {
  if (!raw?.length || !output?.length) return Infinity;
  let max = 0;
  for (const p of output) {
    let best = Infinity;
    for (let i = 0; i < raw.length - 1; i++) {
      best = Math.min(best, pointToSegmentMeters(p, raw[i], raw[i + 1]));
    }
    best = Math.min(
      best,
      haversineMeters(p, raw[0]),
      haversineMeters(p, raw.at(-1)),
    );
    max = Math.max(max, best);
  }
  return max;
}

/**
 * Insert points every ~spacingM along the polyline path (vertex-to-vertex),
 * not along straight chords — avoids cutting across parks between corners.
 */
export function densifyAlongPolyline(coords, spacingM = 12) {
  if (coords.length < 2) return coords;
  const out = [coords[0]];
  let distSince = 0;
  for (let i = 1; i < coords.length; i++) {
    const segStart = coords[i - 1];
    const segEnd = coords[i];
    let segLen = haversineMeters(segStart, segEnd);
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
    const prev = out.at(-1);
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

/** Insert points so no span exceeds maxMeters (straight interpolation between vertices). */
export function densifyPolyline(coords, maxMeters = 150) {
  if (coords.length < 2) return coords;
  const out = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    const a = out.at(-1);
    const b = coords[i];
    const d = haversineMeters(a, b);
    if (d > maxMeters) {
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

export const MAX_SEGMENT_M = 150;
/** Rounded lat/lon can lengthen spans slightly after densify. */
export const MAX_SEGMENT_ROUND_SLACK_M = 8;
export const MAX_DEVIATION_M = 60;

export function dedupeConsecutiveCoords(coords) {
  const out = [];
  for (const c of coords) {
    const prev = out.at(-1);
    if (prev && prev[0] === c[0] && prev[1] === c[1]) continue;
    out.push(c);
  }
  return out;
}

/** Densify, round, and re-densify so shipped shapes honor the segment cap. */
export function finalizeShapeCoords(coords, roundCoord, maxMeters = 150) {
  const inner = Math.max(80, maxMeters - 12);
  let out = densifyPolyline(coords, inner);
  out = dedupeConsecutiveCoords(
    out.map((c) => [roundCoord(c[0]), roundCoord(c[1])]),
  );
  out = densifyPolyline(out, maxMeters - 2);
  return dedupeConsecutiveCoords(
    out.map((c) => [roundCoord(c[0]), roundCoord(c[1])]),
  );
}

export function polylineLengthMeters(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineMeters(coords[i - 1], coords[i]);
  }
  return total;
}

export function validateShapeCoords(output, raw, opts = {}) {
  const maxSeg =
    (opts.maxSegmentM ?? MAX_SEGMENT_M) + (opts.roundSlackM ?? MAX_SEGMENT_ROUND_SLACK_M);
  const maxDev = opts.maxDeviationM ?? MAX_DEVIATION_M;
  const seg = maxSegmentMeters(output);
  const dev = raw ? maxDeviationFromRaw(output, raw) : 0;
  const lenOut = polylineLengthMeters(output);
  const lenRaw = raw ? polylineLengthMeters(raw) : lenOut;
  const lengthRatio = lenRaw > 0 ? lenOut / lenRaw : 1;
  const minRatio = opts.minLengthRatio ?? 0.78;
  const maxRatio = opts.maxLengthRatio ?? 1.35;
  const ratioOk = lengthRatio >= minRatio && lengthRatio <= maxRatio;
  return {
    ok: seg <= maxSeg && dev <= maxDev && ratioOk,
    maxSegmentM: seg,
    maxDeviationM: dev,
    lengthRatio,
  };
}

export function roundCoord5(n) {
  return Math.round(Number(n) * 1e5) / 1e5;
}