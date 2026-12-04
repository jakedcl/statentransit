const EARTH_R = 6_371_000;

function haversineMeters(a, b) {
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

function maxDistanceToPolylineM(points, poly) {
  if (!poly.length) return Infinity;
  let max = 0;
  for (const p of points) {
    let best = Infinity;
    for (let i = 0; i < poly.length - 1; i++) {
      best = Math.min(best, pointToSegmentMeters(p, poly[i], poly[i + 1]));
    }
    best = Math.min(best, haversineMeters(p, poly[0]), haversineMeters(p, poly.at(-1)));
    max = Math.max(max, best);
  }
  return max;
}

function hausdorffMeters(a, b) {
  return Math.max(maxDistanceToPolylineM(a, b), maxDistanceToPolylineM(b, a));
}

function segmentsIntersect(p1, p2, p3, p4) {
  const ccw = (a, b, c) =>
    (c[1] - a[1]) * (b[0] - a[0]) > (b[1] - a[1]) * (c[0] - a[0]);
  return (
    ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4)
  );
}

/** Drop vertices that form a small self-crossing loop. */
function removeSelfIntersections(coords) {
  if (coords.length < 4) return coords;
  const out = [...coords];
  let changed = true;
  while (changed && out.length >= 4) {
    changed = false;
    for (let i = 0; i < out.length - 3; i++) {
      for (let j = i + 2; j < out.length - 1; j++) {
        if (i === 0 && j === out.length - 2) continue;
        if (
          segmentsIntersect(out[i], out[i + 1], out[j], out[j + 1])
        ) {
          out.splice(i + 1, j - i);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }
  return out;
}

/** Remove short back-and-forth spurs (acute reversal). */
function removeSpurs(coords, minLegM = 45) {
  if (coords.length < 3) return coords;
  const out = [coords[0]];
  for (let i = 1; i < coords.length - 1; i++) {
    const prev = out.at(-1);
    const cur = coords[i];
    const next = coords[i + 1];
    const leg1 = haversineMeters(prev, cur);
    const leg2 = haversineMeters(cur, next);
    const legSpan = haversineMeters(prev, next);
    if (leg1 < minLegM && leg2 < minLegM && legSpan < leg1 + leg2 - 15) {
      continue;
    }
    out.push(cur);
  }
  out.push(coords.at(-1));
  return out;
}

function nearestIndexOnPoly(point, poly) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const d = haversineMeters(point, poly[i]);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/**
 * Replace matched spans that wander too far from the GTFS shape with raw coords.
 */
export function blendMatchWithRaw(raw, matched, maxHausdorffM = 60) {
  if (!matched?.length || matched.length < 2) return raw;
  if (hausdorffMeters(raw, matched) <= maxHausdorffM) {
    return removeSpurs(removeSelfIntersections(matched));
  }

  const window = Math.max(4, Math.floor(raw.length / 12));
  const out = [];
  for (let start = 0; start < raw.length; start += window) {
    const end = Math.min(raw.length, start + window + 1);
    const rawSlice = raw.slice(start, end);
    const i0 = nearestIndexOnPoly(rawSlice[0], matched);
    const i1 = nearestIndexOnPoly(rawSlice.at(-1), matched);
    const lo = Math.min(i0, i1);
    const hi = Math.max(i0, i1);
    const matchSlice = matched.slice(lo, hi + 1);
    const use =
      matchSlice.length >= 2 && hausdorffMeters(rawSlice, matchSlice) <= maxHausdorffM
        ? matchSlice
        : rawSlice;
    if (!out.length) out.push(...use);
    else out.push(...use.slice(1));
  }
  const cleaned = removeSpurs(removeSelfIntersections(out));
  return cleaned.length >= 2 ? cleaned : raw;
}

export function cleanMatchedShape(raw, matched) {
  return blendMatchWithRaw(raw, matched, 60);
}