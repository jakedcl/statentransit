#!/usr/bin/env node
/**
 * Plain-node import check for gtfs:build / build-network-map-lines (strip-types).
 * CI runs this so extensionless config imports cannot regress.
 */
await import("../config/route-palette.ts");
await import("../config/line-overlaps.ts");
await import("../src/gtfs/lines-pack.ts");
await import("./network-map-line-geojson.mjs");

const { findDowntownHub } = await import("../config/downtown-hub.ts");
if (typeof findDowntownHub !== "function") {
  throw new Error("config/downtown-hub.ts did not export findDowntownHub");
}

const { buildNetworkMapLinesArtifact } = await import("./build-network-map-lines.mjs");
if (typeof buildNetworkMapLinesArtifact !== "function") {
  throw new Error("build-network-map-lines.mjs did not export buildNetworkMapLinesArtifact");
}

const { buildAgencyNet } = await import("./net-patterns.mjs");
if (typeof buildAgencyNet !== "function") {
  throw new Error("net-patterns.mjs did not export buildAgencyNet");
}

console.log("gtfs build script imports ok");