import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { chordCrossesPark } from "./map-parks.mjs";
import { cleanMatchedShape } from "./osrm-clean.mjs";
import { densifyPolyline, haversineMeters } from "./shape-geometry.mjs";

const OSRM_MATCH_BASE = "https://router.project-osrm.org/match/v1/driving";
/** Public OSRM match allows ~10 trace points per request. */
const CHUNK_SIZE = 10;
const CHUNK_DELAY_MS = 340;
const MATCH_RADIUS_M = 28;

export const DEFAULT_CACHE_PATH = join(
  import.meta.dirname,
  "../src/data/osrm-shape-match-cache.json",
);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function shapeCacheKey(coords) {
  return createHash("sha1")
    .update(coords.map((c) => `${c[0]},${c[1]}`).join("|"))
    .digest("hex");
}

export function loadOsrmCache(path = DEFAULT_CACHE_PATH) {
  if (!existsSync(path)) {
    return { version: 1, entries: {} };
  }
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return { version: 1, entries: {} };
  }
}

export function saveOsrmCache(cache, path = DEFAULT_CACHE_PATH) {
  writeFileSync(path, JSON.stringify(cache));
}

async function matchChunk(coordsLonLat) {
  const coordStr = coordsLonLat
    .map(([lon, lat]) => `${lon},${lat}`)
    .join(";");
  const radiuses = coordsLonLat.map(() => String(MATCH_RADIUS_M)).join(";");
  const url = `${OSRM_MATCH_BASE}/${coordStr}?geometries=geojson&overview=full&tidy=true&radiuses=${radiuses}&gaps=split`;
  const res = await fetch(url, {
    headers: { "User-Agent": "StatenTransit-gtfs-build/1.0" },
  });
  if (!res.ok) {
    throw new Error(`OSRM HTTP ${res.status}`);
  }
  const body = await res.json();
  if (body.code !== "Ok" || !body.matchings?.length) {
    throw new Error(body.message || "OSRM match failed");
  }
  let merged = [];
  for (const m of body.matchings) {
    const coords = m.geometry?.coordinates;
    if (!coords?.length) continue;
    const piece = coords.map(([lon, lat]) => [lat, lon]);
    if (!merged.length) merged = piece;
    else merged.push(...piece.slice(1));
  }
  if (merged.length < 2) {
    throw new Error("OSRM match produced no geometry");
  }
  return merged;
}

/**
 * Map-match a shape via OSRM (batched). Returns { coords, matched }.
 */
export async function matchShapeToRoads(coords) {
  if (coords.length < 2) {
    return { coords, matched: false };
  }
  const lonLat = coords.map(([lat, lon]) => [lon, lat]);
  const merged = [];
  for (let start = 0; start < lonLat.length; start += CHUNK_SIZE - 1) {
    const chunk = lonLat.slice(start, Math.min(lonLat.length, start + CHUNK_SIZE));
    if (chunk.length < 2) break;
    const piece = await matchChunk(chunk);
    if (!merged.length) merged.push(...piece);
    else merged.push(...piece.slice(1));
    if (start + CHUNK_SIZE < lonLat.length) await sleep(CHUNK_DELAY_MS);
  }
  if (merged.length < 2) {
    throw new Error("OSRM returned too few points");
  }
  return { coords: merged, matched: true };
}

function inManhattanCore(point) {
  const [lat, lon] = point;
  return lat > 40.699 && lat < 40.882 && lon > -74.02 && lon < -73.93;
}

function edgeNeedsRoadMatch(a, b) {
  const span = haversineMeters(a, b);
  return (
    chordCrossesPark(a, b) ||
    (span > 40 && (inManhattanCore(a) || inManhattanCore(b)))
  );
}

/**
 * Match sparse GTFS shapes: batch easy spans, map-match park cuts and
 * long Manhattan legs edge-by-edge so traces do not chord open space.
 */
export async function matchGtfsShapeAdaptive(raw) {
  if (raw.length < 2) {
    return { coords: raw, matched: false };
  }
  const merged = [];
  let batch = [raw[0]];

  const flushBatch = async () => {
    if (batch.length < 2) return;
    const piece = await matchShapeToRoads(batch);
    if (!merged.length) merged.push(...piece.coords);
    else merged.push(...piece.coords.slice(1));
    batch = [batch.at(-1)];
    await sleep(CHUNK_DELAY_MS);
  };

  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1];
    const b = raw[i];
    if (edgeNeedsRoadMatch(a, b)) {
      await flushBatch();
      const span = haversineMeters(a, b);
      const trace = densifyPolyline(
        [a, b],
        Math.max(12, Math.min(18, span / 5)),
      );
      const piece = await matchShapeToRoads(trace);
      if (!merged.length) merged.push(...piece.coords);
      else merged.push(...piece.coords.slice(1));
      batch = [b];
      await sleep(CHUNK_DELAY_MS);
    } else {
      batch.push(b);
      if (batch.length >= CHUNK_SIZE) {
        await flushBatch();
      }
    }
  }
  await flushBatch();
  if (merged.length < 2) {
    throw new Error("Adaptive match produced too few points");
  }
  return { coords: merged, matched: true };
}

export async function resolveShapeGeometry(
  coords,
  cache,
  { refresh = false } = {},
) {
  const key = shapeCacheKey(coords);
  const hit = cache.entries[key];
  if (hit && !refresh) {
    return {
      coords: hit.coords,
      matched: Boolean(hit.matched),
      fromCache: true,
    };
  }
  if (!refresh) {
    return { coords, matched: false, fromCache: false };
  }
  try {
    const { coords: matched, matched: ok } = await matchShapeToRoads(coords);
    const finalCoords = ok ? cleanMatchedShape(coords, matched) : coords;
    cache.entries[key] = { matched: ok, coords: finalCoords };
    return { coords: finalCoords, matched: ok, fromCache: false };
  } catch {
    cache.entries[key] = { matched: false, coords };
    return { coords, matched: false, fromCache: false };
  }
}