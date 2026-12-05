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

/**
 * Prefer OSRM-matched geometry. Never splice sparse/dense GTFS chords back in;
 * that reintroduces shortcuts through parks and blocks.
 */
export function cleanMatchedShape(_raw, matched, _maxHausdorffM = 60) {
  if (!matched?.length || matched.length < 2) {
    return _raw?.length ? _raw : matched;
  }
  return removeSpurs(removeSelfIntersections(matched));
}