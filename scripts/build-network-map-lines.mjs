#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildNetworkLineGeojson } from "./network-map-line-geojson.mjs";
import { buildNetworkStopGeojson } from "./network-map-stops-geojson.mjs";
import { addLineOverlaps } from "../config/line-overlaps.ts";
import { packLinesArtifact } from "../src/gtfs/lines-pack.ts";
import { computeFromLinesArtifact } from "./compute-network-map-bounds.mjs";

const DATA_DIR = join(import.meta.dirname, "../src/data");
const MAP_PATH = join(DATA_DIR, "gtfs-network-map.json");
const OUT_PATH = join(DATA_DIR, "network-map-lines.json");
/** What the Worker bundles: same artifact with polyline-packed line geometry. */
const PACKED_OUT_PATH = join(DATA_DIR, "network-map-lines.packed.json");
/** What the Worker bundles for the map shell: routes + stops only (no shapes). */
const WORKER_MAP_OUT_PATH = join(DATA_DIR, "gtfs-network-map.worker.json");

/** Fields only build tooling needs; the Worker never reads them at runtime. */
const BUILD_ONLY_MAP_FIELDS = ["shapes", "shapesRaw", "shapeGaps"];

export function buildWorkerNetworkMap(networkMap) {
  const slim = { ...networkMap };
  for (const key of BUILD_ONLY_MAP_FIELDS) delete slim[key];
  return slim;
}

export function buildNetworkMapLinesArtifact(networkMap, boardStops = null) {
  const { lines: rawLines } = buildNetworkLineGeojson(networkMap);
  // Shared streets: tag each feature with the vertex ranges it owns where routes overlap.
  const { features, overlapSets } = addLineOverlaps(rawLines.features);
  const lines = { ...rawLines, features };
  const stops = buildNetworkStopGeojson(networkMap, boardStops);
  return {
    builtAt: networkMap.builtAt,
    geometrySource: networkMap.geometry?.source ?? null,
    lines,
    overlapSets,
    stops,
    stats: {
      lineFeatures: lines.features.length,
      stopFeatures: stops.features.length,
    },
  };
}

function etagFor(payload) {
  return createHash("sha1").update(JSON.stringify(payload)).digest("hex").slice(0, 16);
}

function main() {
  const networkMap = JSON.parse(readFileSync(MAP_PATH, "utf8"));
  let boardStops = null;
  try {
    const schedule = JSON.parse(
      readFileSync(join(DATA_DIR, "gtfs-schedule.json"), "utf8"),
    );
    boardStops = schedule.routeDirectionBoardStops ?? null;
  } catch {
    /* schedule not built yet */
  }
  const artifact = buildNetworkMapLinesArtifact(networkMap, boardStops);
  artifact.etag = etagFor({ lines: artifact.lines, overlapSets: artifact.overlapSets, stops: artifact.stops });
  writeFileSync(OUT_PATH, JSON.stringify(artifact));
  computeFromLinesArtifact(artifact.lines);
  writeFileSync(PACKED_OUT_PATH, JSON.stringify(packLinesArtifact(artifact)));
  writeFileSync(WORKER_MAP_OUT_PATH, JSON.stringify(buildWorkerNetworkMap(networkMap)));
  const bytes = Buffer.byteLength(JSON.stringify(artifact));
  console.log(
    `Wrote ${OUT_PATH} (${(bytes / 1024).toFixed(1)} KiB) lines=${artifact.stats.lineFeatures} stops=${artifact.stats.stopFeatures}`,
  );
}

if (process.argv[1]?.endsWith("build-network-map-lines.mjs")) main();
