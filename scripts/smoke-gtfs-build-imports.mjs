#!/usr/bin/env node
/**
 * Plain-node import check for gtfs:build / build-network-map-lines (strip-types).
 * CI runs this so extensionless config imports cannot regress.
 */
await import("../config/route-palette.ts");
await import("../config/line-overlaps.ts");
await import("../src/gtfs/lines-pack.ts");
await import("./network-map-line-geojson.mjs");

const { buildNetworkMapLinesArtifact } = await import("./build-network-map-lines.mjs");
if (typeof buildNetworkMapLinesArtifact !== "function") {
  throw new Error("build-network-map-lines.mjs did not export buildNetworkMapLinesArtifact");
}

console.log("gtfs build script imports ok");