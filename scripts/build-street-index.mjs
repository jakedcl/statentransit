#!/usr/bin/env node
/**
 * Build test/fixtures/osm-street-index.json: OpenStreetMap drivable road centerlines
 * (© OpenStreetMap contributors, ODbL) near the drawn SIM routes, for the
 * street-adherence check. Re-run after route geometry changes:
 *   npm run gtfs:street-index                  (Overpass API)
 *   npm run gtfs:street-index -- --roads roads.json
 * where roads.json comes from scripts/osm-roads-from-pbf.py over an OSM extract
 * (e.g. https://download.bbbike.org/osm/bbbike/NewYork/NewYork.osm.pbf) when Overpass
 * is unavailable.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { haversineMeters } from "./shape-geometry.mjs";
import { encodeStreetWay } from "./street-check.mjs";

const ROOT = join(import.meta.dirname, "..");
const NETWORK_MAP_PATH = join(ROOT, "src/data/gtfs-network-map.json");
export const STREET_INDEX_PATH = join(ROOT, "test/fixtures/osm-street-index.json");
const OVERPASS_URLS = [
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const QUERY_CELL_DEG = 0.01;
const KEEP_WITHIN_M = 80;
const NEAR_CELL_DEG = 0.002;
/** Divided highways, bridges, and tunnels: MTA draws one line between OSM's carriageways. */
const HIGHWAY_CLASSES = new Set(["motorway", "motorway_link", "trunk", "trunk_link"]);
const HIGHWAYS =
  "motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|busway|road";

function routeSamples(networkMap) {
  const pts = [];
  for (const coords of Object.values(networkMap.shapes ?? {})) {
    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i];
      const b = coords[i + 1];
      const steps = Math.max(1, Math.ceil(haversineMeters(a, b) / 20));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    pts.push(coords.at(-1));
  }
  return pts;
}

function sampleGrid(samples) {
  const grid = new Map();
  for (const p of samples) {
    const k = `${Math.floor(p[0] / NEAR_CELL_DEG)},${Math.floor(p[1] / NEAR_CELL_DEG)}`;
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(p);
  }
  return grid;
}

function nearRoute(grid, p) {
  const cy = Math.floor(p[0] / NEAR_CELL_DEG);
  const cx = Math.floor(p[1] / NEAR_CELL_DEG);
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (const q of grid.get(`${y},${x}`) ?? []) {
        if (haversineMeters(p, q) <= KEEP_WITHIN_M) return true;
      }
    }
  }
  return false;
}

async function overpass(bboxes) {
  const body = `[out:json][timeout:300];(${bboxes
    .map(([s, w, n, e]) => `way["highway"~"^(${HIGHWAYS})$"](${s},${w},${n},${e});`)
    .join("")});out geom;`;
  let lastError = "";
  for (let attempt = 0; attempt < OVERPASS_URLS.length * 2; attempt++) {
    const url = OVERPASS_URLS[attempt % OVERPASS_URLS.length];
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "StatenTransit-street-index/1.0 (github.com/jakedcl/statentransit)",
        },
        body: `data=${encodeURIComponent(body)}`,
      });
      if (res.ok) return (await res.json()).elements ?? [];
      lastError = `${url} HTTP ${res.status}`;
    } catch (err) {
      lastError = `${url} ${err instanceof Error ? err.message : err}`;
    }
    await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
  }
  throw new Error(`Overpass request failed: ${lastError}`);
}

function clipNearRoute(near, pts, ways) {
  let run = [];
  for (let j = 0; j < pts.length; j++) {
    const keep =
      nearRoute(near, pts[j]) ||
      (j > 0 && nearRoute(near, pts[j - 1])) ||
      (j < pts.length - 1 && nearRoute(near, pts[j + 1]));
    if (keep) run.push(pts[j]);
    else {
      if (run.length >= 2) ways.push(encodeStreetWay(run));
      run = [];
    }
  }
  if (run.length >= 2) ways.push(encodeStreetWay(run));
}

async function overpassWays(samples) {
  const cells = new Set();
  for (const p of samples) {
    cells.add(`${Math.floor(p[0] / QUERY_CELL_DEG)},${Math.floor(p[1] / QUERY_CELL_DEG)}`);
  }
  const bboxes = [...cells].map((k) => {
    const [y, x] = k.split(",").map(Number);
    const r = (n) => Math.round(n * 1e4) / 1e4;
    return [r(y * QUERY_CELL_DEG), r(x * QUERY_CELL_DEG), r((y + 1) * QUERY_CELL_DEG), r((x + 1) * QUERY_CELL_DEG)];
  });
  console.log(`Querying Overpass for ${bboxes.length} cells`);
  const seen = new Set();
  const out = [];
  const BATCH = 80;
  for (let i = 0; i < bboxes.length; i += BATCH) {
    for (const el of await overpass(bboxes.slice(i, i + BATCH))) {
      if (el.type !== "way" || seen.has(el.id) || !el.geometry) continue;
      seen.add(el.id);
      out.push({
        highway: el.tags?.highway ?? "road",
        pts: el.geometry.map((g) => [g.lat, g.lon]),
      });
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return out;
}

async function main() {
  const networkMap = JSON.parse(readFileSync(NETWORK_MAP_PATH, "utf8"));
  const samples = routeSamples(networkMap);
  const near = sampleGrid(samples);
  const roadsArg = process.argv.indexOf("--roads");
  const fromFile = roadsArg > 0 ? process.argv[roadsArg + 1] : null;
  const source = fromFile
    ? JSON.parse(readFileSync(fromFile, "utf8"))
    : await overpassWays(samples);
  const ways = [];
  const highwayWays = [];
  for (const { highway, pts } of source) {
    clipNearRoute(near, pts, HIGHWAY_CLASSES.has(highway) ? highwayWays : ways);
  }
  const index = {
    builtAt: new Date().toISOString(),
    source: fromFile
      ? "OpenStreetMap contributors via BBBike NewYork extract (ODbL)"
      : "OpenStreetMap contributors via Overpass API (ODbL)",
    highways: HIGHWAYS.split("|"),
    keepWithinM: KEEP_WITHIN_M,
    ways,
    highwayWays,
  };
  writeFileSync(STREET_INDEX_PATH, JSON.stringify(index));
  console.log(
    `Wrote ${STREET_INDEX_PATH} (${(JSON.stringify(index).length / 1024).toFixed(0)} KiB) streets=${ways.length} highways=${highwayWays.length}`,
  );
}

if (process.argv[1]?.endsWith("build-street-index.mjs")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
