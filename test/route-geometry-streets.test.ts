import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildStreetIndex,
  checkPolylineOnStreets,
} from "../scripts/street-check.mjs";

type LatLon = [number, number];
type LineFeature = {
  properties: { route: string; dir: number };
  geometry:
    | { type: "LineString"; coordinates: [number, number][] }
    | { type: "MultiLineString"; coordinates: [number, number][][] };
};

const ROOT = join(import.meta.dirname, "..");
const readJson = (rel: string) => JSON.parse(readFileSync(join(ROOT, rel), "utf8"));
const index = buildStreetIndex(readJson("test/fixtures/osm-street-index.json"));
const lines = readJson("src/data/network-map-lines.json").lines.features as LineFeature[];
/** Routes drawn from raw GTFS shapes (not MTA Current Bus Routes); skip chord checks. */
const mtaDrawnRoutes = new Set(
  (readJson("src/data/mta-route-shapes.json").shapes as { route: string }[]).map(
    (s) => s.route,
  ),
);

function runs(f: LineFeature): LatLon[][] {
  const parts =
    f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates;
  return parts.map((run) => run.map(([lon, lat]) => [lat, lon] as LatLon));
}

describe("drawn route geometry stays on streets", () => {
  it("every SIM route-direction is drawn", () => {
    const drawn = new Set(lines.map((f) => `${f.properties.route}:${f.properties.dir}`));
    for (const route of ["SIM25", "SIM30", "SIM31", "SIM22", "SIM15"]) {
      expect(drawn.has(`${route}:0`)).toBe(true);
      expect(drawn.has(`${route}:1`)).toBe(true);
    }
  });

  it("no segment crosses a block or runs >150 m off a street", { timeout: 60_000 }, () => {
    const bad: string[] = [];
    for (const f of lines) {
      if (!mtaDrawnRoutes.has(f.properties.route)) continue;
      for (const run of runs(f)) {
        for (const v of checkPolylineOnStreets(run, index)) {
          bad.push(`${f.properties.route}:${f.properties.dir} ${v.kind} ${v.lengthM}m at ${v.at}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it.each([
    ["chord across City Hall Park blocks", [[40.71377, -74.0071], [40.71139, -74.0043]]],
    ["chord cutting W 42nd St / 9th Ave corner", [[40.75682, -73.99547], [40.75766, -73.99085]]],
    ["chord cutting 9th Ave / W 44th St corner", [[40.75766, -73.99085], [40.75896, -73.99597]]],
  ] as [string, LatLon[]][])("flags a %s", (_name, chord) => {
    expect(checkPolylineOnStreets(chord, index)).toHaveLength(1);
  });

  it("skips undrawn gap segments", () => {
    const chord: LatLon[] = [[40.71377, -74.0071], [40.71139, -74.0043]];
    expect(checkPolylineOnStreets(chord, index, { gaps: [0] })).toEqual([]);
  });
});
