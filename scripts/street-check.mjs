/**
 * Street-adherence check for drawn route geometry against OpenStreetMap drivable roads.
 *
 * Every drawn segment is sampled every SAMPLE_M meters. A sample farther than the
 * tolerance from every road centerline sits inside a block, park, or other off-road
 * space, so the segment is flagged. Manhattan blocks put their interiors ≥30 m from
 * any centerline, so an 18 m street tolerance catches any block crossing. Segments
 * longer than longSegmentM get a stricter street tolerance so a long straight chord
 * can't hide in a wide avenue's slack.
 *
 * Divided highways, bridges, and tunnels are mapped in OSM as separate carriageways
 * while the MTA draws one line between them, so they get a wider tolerance.
 */
import { haversineMeters } from "./shape-geometry.mjs";

export const SAMPLE_M = 8;
export const DEFAULT_MAX_OFF_STREET_M = 18;
export const DEFAULT_LONG_SEGMENT_M = 150;
export const DEFAULT_LONG_SEGMENT_MAX_OFF_STREET_M = 12;
export const DEFAULT_MAX_OFF_HIGHWAY_M = 35;

/**
 * Bus-only facilities the MTA routes use that OSM does not map as drivable roads.
 * Samples inside these circles are not flagged.
 */
export const BUS_FACILITY_ALLOWANCES = [
  {
    name: "Staten Island Mall bus terminal loop",
    center: [40.5606, -74.1712],
    radiusM: 90,
  },
];

const CELL_DEG = 0.002;

/** Decode delta-encoded 1e-5 ways into [lat, lon] polylines. */
export function decodeStreetWays(flatWays) {
  return flatWays.map((flat) => {
    const pts = [];
    let lat = 0;
    let lon = 0;
    for (let i = 0; i < flat.length; i += 2) {
      lat += flat[i];
      lon += flat[i + 1];
      pts.push([lat / 1e5, lon / 1e5]);
    }
    return pts;
  });
}

export function encodeStreetWay(points) {
  const flat = [];
  let lat = 0;
  let lon = 0;
  for (const [la, lo] of points) {
    const qa = Math.round(la * 1e5);
    const qo = Math.round(lo * 1e5);
    flat.push(qa - lat, qo - lon);
    lat = qa;
    lon = qo;
  }
  return flat;
}

function buildGrid(ways) {
  const grid = new Map();
  for (const way of ways) {
    for (let i = 0; i < way.length - 1; i++) {
      const a = way[i];
      const b = way[i + 1];
      const la0 = Math.floor(Math.min(a[0], b[0]) / CELL_DEG);
      const la1 = Math.floor(Math.max(a[0], b[0]) / CELL_DEG);
      const lo0 = Math.floor(Math.min(a[1], b[1]) / CELL_DEG);
      const lo1 = Math.floor(Math.max(a[1], b[1]) / CELL_DEG);
      for (let y = la0; y <= la1; y++) {
        for (let x = lo0; x <= lo1; x++) {
          const k = `${y},${x}`;
          let list = grid.get(k);
          if (!list) grid.set(k, (list = []));
          list.push([a, b]);
        }
      }
    }
  }
  return grid;
}

/** Spatial index over the committed street index (streets + highway carriageways). */
export function buildStreetIndex(index) {
  return {
    streets: buildGrid(decodeStreetWays(index.ways ?? [])),
    highways: buildGrid(decodeStreetWays(index.highwayWays ?? [])),
  };
}

function pointSegmentMeters(p, a, b) {
  const kx = Math.cos((p[0] * Math.PI) / 180) * 111_320;
  const ky = 110_540;
  const ax = (a[1] - p[1]) * kx;
  const ay = (a[0] - p[0]) * ky;
  const bx = (b[1] - p[1]) * kx;
  const by = (b[0] - p[0]) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Distance (m) from p to the nearest centerline in grid (Infinity beyond ~1 cell). */
export function distanceToRoad(grid, p) {
  const cy = Math.floor(p[0] / CELL_DEG);
  const cx = Math.floor(p[1] / CELL_DEG);
  let best = Infinity;
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      const list = grid.get(`${y},${x}`);
      if (!list) continue;
      for (const [a, b] of list) {
        const d = pointSegmentMeters(p, a, b);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

function inAllowance(p, allowances) {
  return allowances.some((a) => haversineMeters(p, a.center) <= a.radiusM);
}

/**
 * How far off-road a sample is, scaled to its tolerance: >1 means off the network.
 * Streets use streetTolM; highway carriageways use highwayTolM.
 */
function offRoadRatio(index, p, streetTolM, highwayTolM) {
  const ds = distanceToRoad(index.streets, p) / streetTolM;
  const dh = distanceToRoad(index.highways, p) / highwayTolM;
  return Math.min(ds, dh);
}

/**
 * Check one drawn polyline. `gaps` are undrawn segment indices (i = segment i→i+1).
 * Returns violations: { index, lengthM, worstOffStreetM, at, kind }.
 */
export function checkPolylineOnStreets(coords, index, opts = {}) {
  const maxOff = opts.maxOffStreetM ?? DEFAULT_MAX_OFF_STREET_M;
  const longM = opts.longSegmentM ?? DEFAULT_LONG_SEGMENT_M;
  const longMaxOff = opts.longSegmentMaxOffStreetM ?? DEFAULT_LONG_SEGMENT_MAX_OFF_STREET_M;
  const highwayTol = opts.maxOffHighwayM ?? DEFAULT_MAX_OFF_HIGHWAY_M;
  const allowances = opts.allowances ?? BUS_FACILITY_ALLOWANCES;
  const gaps = new Set(opts.gaps ?? []);
  const violations = [];
  for (let i = 0; i < coords.length - 1; i++) {
    if (gaps.has(i)) continue;
    const a = coords[i];
    const b = coords[i + 1];
    const len = haversineMeters(a, b);
    const streetTol = len > longM ? longMaxOff : maxOff;
    const steps = Math.max(1, Math.ceil(len / SAMPLE_M));
    let worst = 0;
    let at = a;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (inAllowance(p, allowances)) continue;
      const r = offRoadRatio(index, p, streetTol, highwayTol);
      if (r > worst) {
        worst = r;
        at = p;
      }
    }
    if (worst > 1) {
      violations.push({
        index: i,
        lengthM: Math.round(len),
        worstOffStreetM: Math.round(distanceToRoad(index.streets, at)),
        at: [Math.round(at[0] * 1e5) / 1e5, Math.round(at[1] * 1e5) / 1e5],
        kind: len > longM ? "long-off-street" : "block-crossing",
      });
    }
  }
  return violations;
}

/** Check every drawn route-direction in a network map. */
export function checkNetworkMapOnStreets(networkMap, index, opts = {}) {
  const results = [];
  for (const [route, meta] of Object.entries(networkMap.routes ?? {})) {
    for (const dir of meta.directions ?? []) {
      const coords = dir.shapeRef ? networkMap.shapes?.[dir.shapeRef] : null;
      if (!coords || coords.length < 2) continue;
      const violations = checkPolylineOnStreets(coords, index, {
        ...opts,
        gaps: networkMap.shapeGaps?.[dir.shapeRef] ?? [],
      });
      results.push({ route, directionId: dir.directionId, shapeRef: dir.shapeRef, violations });
    }
  }
  return results;
}
