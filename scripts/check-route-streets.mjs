#!/usr/bin/env node
/**
 * Flag drawn route segments that leave the street network (block crossings, long
 * off-street chords). Usage: npm run gtfs:check-streets [-- path/to/gtfs-network-map.json]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildStreetIndex, checkNetworkMapOnStreets } from "./street-check.mjs";

const ROOT = join(import.meta.dirname, "..");
const mapPath = process.argv[2] ?? join(ROOT, "src/data/gtfs-network-map.json");
const networkMap = JSON.parse(readFileSync(mapPath, "utf8"));
const index = JSON.parse(readFileSync(join(ROOT, "test/fixtures/osm-street-index.json"), "utf8"));
const results = checkNetworkMapOnStreets(networkMap, buildStreetIndex(index));

let total = 0;
for (const r of results) {
  total += r.violations.length;
  for (const v of r.violations) {
    console.log(
      `${r.route}:${r.directionId} seg ${v.index} ${v.kind} len=${v.lengthM}m off-street=${v.worstOffStreetM}m at ${v.at.join(",")}`,
    );
  }
}
console.log(`${results.length} route-directions checked, ${total} violations`);
process.exit(total ? 1 : 0);
