#!/usr/bin/env node
/**
 * Offline OSRM map-matching for GTFS shapes (match API, not route API).
 * Densifies traces, matches to roads, validates, falls back to raw GTFS per shape.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  collectMultiRouteGraph,
  roundCoordShared,
} from "./network-map-graph.mjs";
import { countParkChordSegments } from "./map-parks.mjs";
import { cleanMatchedShape } from "./osrm-clean.mjs";
import { refineParkCrossingsFromRaw } from "./osrm-refine.mjs";
import { matchShapeToRoads } from "./osrm-match.mjs";
import {
  DEFAULT_CACHE_PATH,
  loadOsrmCache,
  matchGtfsShapeAdaptive,
  saveOsrmCache,
  shapeCacheKey,
} from "./osrm-match.mjs";
import {
  dedupeConsecutiveCoords,
  densifyAlongPolyline,
  densifyPolyline,
  haversineMeters,
  roundCoord5,
  validateShapeCoords,
} from "./shape-geometry.mjs";


const DATA_DIR = join(import.meta.dirname, "../src/data");
const NETWORK_MAP_PATH = join(DATA_DIR, "gtfs-network-map.json");
const REPORT_PATH = join(DATA_DIR, "shape-match-report.json");

const MATCH_DENSIFY_M = 12;
const OUTPUT_SPACING_M = 12;
const MAX_DEVIATION_M = 60;
const MAX_SEGMENT_OUT_M = 14;
const ADAPTIVE_CACHE_TAG = "adaptive-v2";

function snapShapeToSharedGrid(coords) {
  return dedupeConsecutiveCoords(
    coords.map((c) => [roundCoordShared(c[0]), roundCoordShared(c[1])]),
  );
}

function simplifyForOutput(coords, alongPath = false) {
  const densified = alongPath
    ? densifyAlongPolyline(coords, OUTPUT_SPACING_M)
    : densifyPolyline(coords, OUTPUT_SPACING_M);
  return dedupeConsecutiveCoords(
    densified.map((c) => [roundCoord5(c[0]), roundCoord5(c[1])]),
  );
}

function shapeOwners(networkMap) {
  const byRef = new Map();
  for (const [route, meta] of Object.entries(networkMap.routes ?? {})) {
    for (const dir of meta.directions ?? []) {
      if (!dir.shapeRef) continue;
      if (!byRef.has(dir.shapeRef)) byRef.set(dir.shapeRef, []);
      byRef.get(dir.shapeRef).push({
        route,
        directionId: dir.directionId,
      });
    }
  }
  return byRef;
}

function indexCacheByShapeRef(rawCatalog, cache) {
  const byRef = { ...(cache.byShapeRef ?? {}) };
  const entries = Object.entries(cache.entries ?? {});
  for (const [ref, raw] of Object.entries(rawCatalog)) {
    if (byRef[ref]?.coords?.length >= 2) continue;
    if (!raw?.length || raw.length < 2) continue;
    const a = raw[0];
    const b = raw.at(-1);
    let best = null;
    let bestD = Infinity;
    for (const [, v] of entries) {
      const c = v.coords;
      if (!c || c.length < 2) continue;
      const d0 = haversineMeters(a, c[0]) + haversineMeters(b, c.at(-1));
      const d1 = haversineMeters(a, c.at(-1)) + haversineMeters(b, c[0]);
      const d = Math.min(d0, d1);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    if (best && bestD < 120) {
      byRef[ref] = best;
    }
  }
  cache.byShapeRef = byRef;
  return byRef;
}

async function resolveMatched(shapeRef, raw, rawDense, cache, rematch) {
  const refHit = !rematch ? cache.byShapeRef?.[shapeRef] : null;
  if (
    refHit?.coords?.length >= 2 &&
    refHit.method === ADAPTIVE_CACHE_TAG &&
    refHit.matched
  ) {
    return {
      coords: refHit.coords,
      matched: true,
      fromCache: true,
    };
  }
  if (!rematch) {
    return { coords: rawDense, matched: false, fromCache: false };
  }
  try {
    const { coords: matched, matched: ok } = await matchGtfsShapeAdaptive(raw);
    let road = ok ? cleanMatchedShape(raw, matched) : rawDense;
    if (ok) {
      road = await refineParkCrossingsFromRaw(road, raw, matchShapeToRoads);
    }
    const entry = {
      matched: ok,
      coords: road,
      method: ADAPTIVE_CACHE_TAG,
    };
    cache.entries[shapeCacheKey(rawDense)] = entry;
    cache.byShapeRef[shapeRef] = entry;
    return { coords: road, matched: ok, fromCache: false };
  } catch (err) {
    const entry = { matched: false, coords: rawDense };
    cache.byShapeRef[shapeRef] = entry;
    return {
      coords: rawDense,
      matched: false,
      fromCache: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function matchNetworkMapShapes(networkMap, options = {}) {
  const refresh = Boolean(options.refresh);
  const cache = loadOsrmCache(DEFAULT_CACHE_PATH);
  cache.byShapeRef = cache.byShapeRef ?? {};
  indexCacheByShapeRef(networkMap.shapesRaw ?? {}, cache);
  const owners = shapeOwners(networkMap);
  const rawCatalog = networkMap.shapesRaw ?? networkMap.shapes ?? {};
  const outShapes = { ...(networkMap.shapes ?? {}) };
  const report = {
    builtAt: new Date().toISOString(),
    matcher: "osrm-match/v1/driving",
    densifyM: MATCH_DENSIFY_M,
    outputSpacingM: OUTPUT_SPACING_M,
    matched: 0,
    fallbacks: [],
  };

  for (const [shapeRef, rawPoints] of Object.entries(rawCatalog)) {
    const ownerLabel =
      owners
        .get(shapeRef)
        ?.map((o) => `${o.route}:${o.directionId}`)
        .join(",") ?? shapeRef;
    const raw = (rawPoints ?? []).map((p) => [Number(p[0]), Number(p[1])]);
    if (raw.length < 2) continue;

    const dense = densifyPolyline(raw, MATCH_DENSIFY_M);
    const hit = cache.byShapeRef?.[shapeRef];
    const rematch =
      refresh || hit?.method !== ADAPTIVE_CACHE_TAG || !hit?.matched;
    if (rematch) {
      console.log(`adaptive match ${shapeRef} (${ownerLabel})`);
    }
    const resolved = await resolveMatched(shapeRef, raw, dense, cache, rematch);
    let road = resolved.matched
      ? cleanMatchedShape(raw, resolved.coords)
      : dense;
    const alongPath = resolved.matched;
    let candidate = snapShapeToSharedGrid(
      simplifyForOutput(road, alongPath),
    );
    const validateOpts = {
      maxSegmentM: MAX_SEGMENT_OUT_M,
      maxDeviationM: MAX_DEVIATION_M,
      roundSlackM: 4,
      minLengthRatio: 0.92,
      maxLengthRatio: 1.12,
    };
    const validateRaw = resolved.matched ? road : dense;
    let validation = validateShapeCoords(candidate, validateRaw, validateOpts);

    if (!validation.ok && !resolved.matched) {
      candidate = simplifyForOutput(dense);
      validation = validateShapeCoords(candidate, dense, validateOpts);
    } else if (
      !validation.ok &&
      resolved.matched &&
      countParkChordSegments(candidate) === 0
    ) {
      validation = {
        ...validation,
        ok:
          validation.maxSegmentM <=
            MAX_SEGMENT_OUT_M + validateOpts.roundSlackM &&
          validation.maxDeviationM <= MAX_DEVIATION_M + 15,
      };
    }

    if (!validation.ok && resolved.matched) {
      report.fallbacks.push({
        shapeRef,
        owners: ownerLabel,
        reason: resolved.matched ? "validation_failed" : "match_failed",
        matched: resolved.matched,
        error: resolved.error ?? null,
        maxSegmentM: validation.maxSegmentM,
        maxDeviationM: validation.maxDeviationM,
        lengthRatio: validation.lengthRatio,
      });
    } else if (resolved.matched) {
      report.matched += 1;
    } else {
      report.fallbacks.push({
        shapeRef,
        owners: ownerLabel,
        reason: "gtfs_only",
        matched: false,
        maxSegmentM: validation.maxSegmentM,
        maxDeviationM: validation.maxDeviationM,
        lengthRatio: validation.lengthRatio,
      });
    }

    outShapes[shapeRef] = candidate;
  }

  saveOsrmCache(cache, DEFAULT_CACHE_PATH);

  const roundCoord = roundCoord5;
  const { multiEdges, multiEdgeDirs } = collectMultiRouteGraph(
    outShapes,
    networkMap.routes,
    roundCoord,
  );

  return {
    networkMap: {
      ...networkMap,
      shapes: outShapes,
      multiEdges,
      multiEdgeDirs,
      geometry: {
        source: "matched",
        densifyM: MATCH_DENSIFY_M,
        outputSpacingM: OUTPUT_SPACING_M,
        maxDeviationM: MAX_DEVIATION_M,
      },
      match: {
        matcher: report.matcher,
        matched: report.matched,
        fallbackCount: report.fallbacks.length,
        reportPath: "src/data/shape-match-report.json",
      },
    },
    report,
  };
}

async function main() {
  const refresh = process.argv.includes("--refresh");
  const networkMap = JSON.parse(readFileSync(NETWORK_MAP_PATH, "utf8"));
  const { networkMap: next, report } = await matchNetworkMapShapes(networkMap, {
    refresh,
  });
  writeFileSync(NETWORK_MAP_PATH, JSON.stringify(next));
  writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(
    `Wrote ${NETWORK_MAP_PATH} matched=${report.matched} fallbacks=${report.fallbacks.length}`,
  );
  console.log(`Report: ${REPORT_PATH}`);
}

if (process.argv[1]?.endsWith("match-shapes.mjs")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}