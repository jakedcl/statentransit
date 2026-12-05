import { chordCrossesPark, countParkChordSegments } from "./map-parks.mjs";
import { inManhattanCore } from "./map-blocks.mjs";
import { cleanMatchedShape } from "./osrm-clean.mjs";
import { densifyPolyline, haversineMeters } from "./shape-geometry.mjs";

function nearestIndex(point, poly) {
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

async function matchEdge(a, b, matchShapeToRoads) {
  const trace = densifyPolyline([a, b], 15);
  const { coords, matched } = await matchShapeToRoads(trace);
  if (!matched || coords.length < 2) return [a, b];
  return cleanMatchedShape(trace, coords);
}

function spanNeedsStreetRepair(a, b) {
  const span = haversineMeters(a, b);
  if (span < 18) return false;
  if (chordCrossesPark(a, b)) return true;
  return (
    span > 32 &&
    (inManhattanCore(a) || inManhattanCore(b)) &&
    span < 220
  );
}

/**
 * Replace straight map-match spans with per-edge OSRM along the sparse GTFS leg.
 */
export async function repairStreetSpansFromRaw(road, raw, matchShapeToRoads) {
  if (!road?.length || road.length < 2 || !raw?.length) return road;
  let cur = road;
  const maxPasses = 32;
  for (let pass = 0; pass < maxPasses; pass++) {
    let repaired = null;
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i];
      const b = cur[i + 1];
      if (!spanNeedsStreetRepair(a, b)) continue;
      const i0 = nearestIndex(a, raw);
      const i1 = nearestIndex(b, raw);
      const lo = Math.min(i0, i1);
      const hi = Math.max(i0, i1);
      if (hi <= lo) continue;
      const merged = [];
      for (let j = lo + 1; j <= hi; j++) {
        const piece = await matchEdge(raw[j - 1], raw[j], matchShapeToRoads);
        if (!merged.length) merged.push(...piece);
        else merged.push(...piece.slice(1));
      }
      repaired = [...cur.slice(0, i), ...merged, ...cur.slice(i + 2)];
      break;
    }
    if (!repaired) break;
    cur = cleanMatchedShape(raw, repaired);
  }
  return cur;
}

export async function refineParkCrossingsFromRaw(road, raw, matchShapeToRoads) {
  let needs = countParkChordSegments(road) > 0;
  if (!needs) {
    for (let i = 1; i < road.length; i++) {
      if (spanNeedsStreetRepair(road[i - 1], road[i])) {
        needs = true;
        break;
      }
    }
  }
  if (!needs) return road;
  return repairStreetSpansFromRaw(road, raw, matchShapeToRoads);
}