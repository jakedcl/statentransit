#!/usr/bin/env node
/**
 * Route geometry from the MTA "Current Bus Routes" open dataset (data.ny.gov h2wf-afav):
 * the street-level paths NYCT uses for planning and customer maps. Shared streets carry
 * identical vertices across routes, so overlapping routes collapse onto one path.
 *
 * Each GTFS route-direction keeps its trip-shape span (service trimmed); the MTA
 * polyline is cut to that span and replaces the sparse GTFS geometry.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { haversineMeters } from "./shape-geometry.mjs";

export const MTA_BUS_ROUTES_DATASET = "h2wf-afav";
export const MTA_BUS_ROUTES_URL = `https://data.ny.gov/resource/${MTA_BUS_ROUTES_DATASET}.json`;
export const MTA_SNAPSHOT_PATH = join(
  import.meta.dirname,
  "../src/data/mta-route-shapes.json",
);
const NETWORK_MAP_PATH = join(import.meta.dirname, "../src/data/gtfs-network-map.json");

/** Gaps in the MTA polyline larger than this stay undrawn (mall loops, layovers). */
export const MTA_GAP_M = 30;

function round5(n) {
  return Math.round(Number(n) * 1e5) / 1e5;
}

function samePoint(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

/** MultiLineString parts ([lon, lat]) → ordered runs of [lat, lon]. */
export function stitchMultiLine(parts) {
  const runs = [];
  let cur = [];
  for (const part of parts) {
    const pts = part.map(([lon, lat]) => [round5(lat), round5(lon)]);
    if (!pts.length) continue;
    if (cur.length && samePoint(cur.at(-1), pts[0])) {
      for (const p of pts.slice(1)) if (!samePoint(cur.at(-1), p)) cur.push(p);
      continue;
    }
    if (cur.length >= 2) runs.push(cur);
    cur = [];
    for (const p of pts) if (!cur.length || !samePoint(cur.at(-1), p)) cur.push(p);
  }
  if (cur.length >= 2) runs.push(cur);
  return mergeCloseRuns(runs);
}

function mergeCloseRuns(runs) {
  const out = [];
  for (const run of runs) {
    const prev = out.at(-1);
    if (prev && haversineMeters(prev.at(-1), run[0]) <= MTA_GAP_M) {
      prev.push(...run);
    } else {
      out.push([...run]);
    }
  }
  return out;
}

export async function fetchMtaRouteShapes(prefix = "SIM") {
  const params = new URLSearchParams({
    $select: "route_id,direction_id,shape_id,valid_from,valid_to,bundle,geometry",
    $where: `in_effect='true' AND starts_with(route_id,'${prefix}')`,
    $order: "route_id,direction_id,shape_id",
    $limit: "5000",
  });
  const res = await fetch(`${MTA_BUS_ROUTES_URL}?${params}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`data.ny.gov HTTP ${res.status}`);
  const rows = await res.json();
  const shapes = [];
  for (const row of rows) {
    const coords = row.geometry?.coordinates;
    if (!row.route_id || !coords?.length) continue;
    const parts = row.geometry.type === "LineString" ? [coords] : coords;
    const runs = stitchMultiLine(parts);
    if (!runs.length) continue;
    shapes.push({
      route: row.route_id,
      directionId: Number(row.direction_id) || 0,
      shapeId: row.shape_id,
      bundle: row.bundle ?? null,
      validFrom: row.valid_from?.slice(0, 10) ?? null,
      validTo: row.valid_to?.slice(0, 10) ?? null,
      runs,
    });
  }
  if (!shapes.length) throw new Error("data.ny.gov returned no SIM route shapes");
  return {
    fetchedAt: new Date().toISOString(),
    source: `https://data.ny.gov/d/${MTA_BUS_ROUTES_DATASET}`,
    shapes,
  };
}

export function loadMtaSnapshot(path = MTA_SNAPSHOT_PATH) {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Live fetch with the committed snapshot as fallback (offline builds, API outages). */
export async function resolveMtaSnapshot({
  offline = false,
  requireFresh = false,
} = {}) {
  if (!offline) {
    try {
      const snap = await fetchMtaRouteShapes();
      writeFileSync(MTA_SNAPSHOT_PATH, JSON.stringify(snap));
      return snap;
    } catch (err) {
      if (requireFresh) throw err;
      console.warn(
        `MTA route shapes fetch failed (${err instanceof Error ? err.message : err}); using committed snapshot`,
      );
    }
  }
  const snap = loadMtaSnapshot();
  if (!snap) throw new Error(`No MTA route shape snapshot at ${MTA_SNAPSHOT_PATH}`);
  return snap;
}

/** Flatten runs into one polyline; gapAfter marks segment i→i+1 as undrawn. */
function flattenRuns(runs) {
  const coords = [];
  const gapAfter = [];
  for (const run of runs) {
    if (coords.length) gapAfter.push(coords.length - 1);
    coords.push(...run);
  }
  return { coords, gapAfter: new Set(gapAfter) };
}

function cumulative(coords) {
  const along = [0];
  for (let i = 1; i < coords.length; i++) {
    along.push(along[i - 1] + haversineMeters(coords[i - 1], coords[i]));
  }
  return along;
}

/** Project p onto segment ab in a local planar frame; returns t in [0,1] and distance (m). */
function projectOnSegment(p, a, b) {
  const kx = Math.cos((p[0] * Math.PI) / 180) * 111_320;
  const ky = 110_540;
  const ax = a[1] * kx;
  const ay = a[0] * ky;
  const bx = b[1] * kx - ax;
  const by = b[0] * ky - ay;
  const px = p[1] * kx - ax;
  const py = p[0] * ky - ay;
  const len2 = bx * bx + by * by;
  const t = len2 > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
  const dx = px - t * bx;
  const dy = py - t * by;
  return { t, d: Math.hypot(dx, dy) };
}

function projectOnPolyline(p, coords, along, fromS = -Infinity) {
  let best = null;
  for (let i = 0; i < coords.length - 1; i++) {
    const segLen = along[i + 1] - along[i];
    const { t, d } = projectOnSegment(p, coords[i], coords[i + 1]);
    const s = along[i] + t * segLen;
    if (s < fromS) continue;
    if (!best || d < best.d) best = { i, t, s, d };
  }
  return best;
}

function meanDistanceToPolyline(points, coords, along) {
  if (!points.length) return Infinity;
  let sum = 0;
  for (const p of points) sum += projectOnPolyline(p, coords, along)?.d ?? 1e6;
  return sum / points.length;
}

function lerp(a, b, t) {
  return [round5(a[0] + (b[0] - a[0]) * t), round5(a[1] + (b[1] - a[1]) * t)];
}

/** Cut polyline to [start, end] projections; returns coords + gap indices in the cut. */
function cutPolyline(coords, gapAfter, start, end) {
  const out = [lerp(coords[start.i], coords[start.i + 1], start.t)];
  const gaps = [];
  for (let i = start.i + 1; i <= end.i; i++) {
    if (gapAfter.has(i - 1) && i - 1 >= start.i) gaps.push(out.length - 1);
    if (!samePoint(out.at(-1), coords[i])) out.push(coords[i]);
  }
  const tail = lerp(coords[end.i], coords[end.i + 1], end.t);
  if (gapAfter.has(end.i) && end.t > 0) gaps.push(out.length - 1);
  if (!samePoint(out.at(-1), tail)) out.push(tail);
  return { coords: out, gaps: [...new Set(gaps)].filter((g) => g < out.length - 1) };
}

/**
 * Fit an MTA polyline to a GTFS route-direction: choose the closest variant, then trim
 * to the GTFS service span (first pickup → last drop-off).
 */
export function fitMtaShapeToGtfs(candidates, gtfsRaw) {
  if (!candidates.length || gtfsRaw.length < 2) return null;
  let best = null;
  for (const cand of candidates) {
    const { coords, gapAfter } = flattenRuns(cand.runs);
    const along = cumulative(coords);
    const score = meanDistanceToPolyline(gtfsRaw, coords, along);
    if (!best || score < best.score) best = { cand, coords, gapAfter, along, score };
  }
  const start = projectOnPolyline(gtfsRaw[0], best.coords, best.along);
  const end = projectOnPolyline(gtfsRaw.at(-1), best.coords, best.along, start.s + 1);
  if (!start || !end || end.s <= start.s) return null;
  const cut = cutPolyline(best.coords, best.gapAfter, start, end);
  return {
    shapeId: best.cand.shapeId,
    coords: cut.coords,
    gaps: cut.gaps,
    meanDistanceM: best.score,
    startOffsetM: start.d,
    endOffsetM: end.d,
  };
}

/**
 * Replace network-map shapes with MTA geometry. GTFS trip shapes stay in shapesRaw
 * (keyed by the new shapeRef) for re-fitting and comparison.
 */
export function applyMtaShapes(networkMap, snapshot) {
  const rawCatalog = networkMap.shapesRaw ?? {};
  const byRouteDir = new Map();
  for (const s of snapshot.shapes) {
    const key = `${s.route}:${s.directionId}`;
    if (!byRouteDir.has(key)) byRouteDir.set(key, []);
    byRouteDir.get(key).push(s);
  }
  const shapes = {};
  const shapesRaw = {};
  const shapeGaps = {};
  const mtaRoutes = new Set(snapshot.shapes.map((s) => s.route));
  const report = {
    source: snapshot.source,
    fetchedAt: snapshot.fetchedAt,
    fitted: [],
    unmatched: [],
    gtfsShapeFallback: [],
  };
  const routes = {};
  for (const [short, route] of Object.entries(networkMap.routes ?? {})) {
    const directions = [];
    for (const dir of route.directions ?? []) {
      const raw = dir.shapeRef ? (rawCatalog[dir.shapeRef] ?? networkMap.shapes?.[dir.shapeRef]) : null;
      if (!raw || raw.length < 2) {
        directions.push(dir);
        continue;
      }
      if (!mtaRoutes.has(short)) {
        const ref = dir.shapeRef;
        shapes[ref] = raw;
        shapesRaw[ref] = raw;
        report.gtfsShapeFallback.push({
          route: short,
          directionId: dir.directionId,
          reason: "not in MTA Current Bus Routes",
        });
        directions.push(dir);
        continue;
      }
      const fit = fitMtaShapeToGtfs(byRouteDir.get(`${short}:${dir.directionId}`) ?? [], raw);
      if (!fit || fit.meanDistanceM > 60) {
        const ref = dir.shapeRef;
        shapes[ref] = raw;
        shapesRaw[ref] = raw;
        report.unmatched.push({
          route: short,
          directionId: dir.directionId,
          reason: fit ? `mean distance ${fit.meanDistanceM.toFixed(0)} m` : "no MTA shape",
        });
        directions.push(dir);
        continue;
      }
      const ref = fit.shapeId;
      shapes[ref] = fit.coords;
      shapesRaw[ref] = raw;
      if (fit.gaps.length) shapeGaps[ref] = fit.gaps;
      report.fitted.push({
        route: short,
        directionId: dir.directionId,
        shapeId: fit.shapeId,
        points: fit.coords.length,
        meanDistanceM: Math.round(fit.meanDistanceM * 10) / 10,
        startOffsetM: Math.round(fit.startOffsetM),
        endOffsetM: Math.round(fit.endOffsetM),
      });
      directions.push({ ...dir, shapeRef: ref });
    }
    routes[short] = { ...route, directions };
  }
  const next = { ...networkMap, routes, shapes, shapesRaw, shapeGaps };
  delete next.multiEdges;
  delete next.multiEdgeDirs;
  delete next.osrm;
  delete next.match;
  next.geometry = {
    source: "mta-current-bus-routes",
    dataset: snapshot.source,
    fetchedAt: snapshot.fetchedAt,
    unmatched: report.unmatched.length,
    gtfsShapeFallback: report.gtfsShapeFallback.length,
  };
  return { networkMap: next, report };
}

async function main() {
  const offline = process.argv.includes("--offline");
  const snapshot = await resolveMtaSnapshot({ offline });
  const networkMap = JSON.parse(readFileSync(NETWORK_MAP_PATH, "utf8"));
  const { networkMap: next, report } = applyMtaShapes(networkMap, snapshot);
  writeFileSync(NETWORK_MAP_PATH, JSON.stringify(next));
  for (const f of report.fitted) {
    console.log(
      `${f.route}:${f.directionId} ← ${f.shapeId} pts=${f.points} meanΔ=${f.meanDistanceM}m ends=${f.startOffsetM}/${f.endOffsetM}m`,
    );
  }
  for (const f of report.gtfsShapeFallback) {
    console.log(`GTFS shapes fallback: ${f.route}:${f.directionId} (${f.reason})`);
  }
  for (const u of report.unmatched) console.warn(`UNMATCHED ${u.route}:${u.directionId} (${u.reason})`);
  console.log(
    `Wrote ${NETWORK_MAP_PATH} fitted=${report.fitted.length} unmatched=${report.unmatched.length} gtfsFallback=${report.gtfsShapeFallback.length}`,
  );
  execSync("node --experimental-strip-types scripts/build-network-map-lines.mjs", {
    stdio: "inherit",
    cwd: join(import.meta.dirname, ".."),
  });
}

if (process.argv[1]?.endsWith("mta-route-shapes.mjs")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
