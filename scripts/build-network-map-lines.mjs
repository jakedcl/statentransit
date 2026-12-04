#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildDirectionShapes } from "./direction-shapes.mjs";
import { buildNetworkLineGeojson } from "./network-map-line-geojson.mjs";
import { buildNetworkStopGeojson } from "./network-map-stops-geojson.mjs";

const DATA_DIR = join(import.meta.dirname, "../src/data");
const MAP_PATH = join(DATA_DIR, "gtfs-network-map.json");
const OUT_PATH = join(DATA_DIR, "network-map-lines.json");

export function buildNetworkMapLinesArtifact(networkMap) {
  const { lines, chevrons } = buildNetworkLineGeojson(networkMap);
  const stops = buildNetworkStopGeojson(networkMap);
  const directionShapes = buildDirectionShapes(networkMap);
  return {
    builtAt: networkMap.builtAt,
    lines,
    chevrons,
    stops,
    directionShapes,
    stats: {
      lineFeatures: lines.features.length,
      chevronFeatures: chevrons.features.length,
      stopFeatures: stops.features.length,
      directionShapeRoutes: Object.keys(directionShapes).length,
    },
  };
}

function etagFor(payload) {
  return createHash("sha1").update(JSON.stringify(payload)).digest("hex").slice(0, 16);
}

function main() {
  const networkMap = JSON.parse(readFileSync(MAP_PATH, "utf8"));
  const artifact = buildNetworkMapLinesArtifact(networkMap);
  artifact.etag = etagFor({
    lines: artifact.lines,
    chevrons: artifact.chevrons,
    stops: artifact.stops,
    directionShapes: artifact.directionShapes,
  });
  writeFileSync(OUT_PATH, JSON.stringify(artifact));
  const bytes = Buffer.byteLength(JSON.stringify(artifact));
  console.log(
    `Wrote ${OUT_PATH} (${(bytes / 1024).toFixed(1)} KiB) lines=${artifact.stats.lineFeatures} chevrons=${artifact.stats.chevronFeatures} stops=${artifact.stats.stopFeatures}`,
  );
}

if (process.argv[1]?.endsWith("build-network-map-lines.mjs")) main();