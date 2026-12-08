import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildWorkerNetworkMap } from "../scripts/build-network-map-lines.mjs";
import { networkMapLinesData } from "../src/gtfs/network-map-lines-data";
import { networkMapData } from "../src/gtfs/network-map-data";
import { decodePolyline, encodePolyline } from "../src/gtfs/lines-pack";

const DATA_DIR = join(import.meta.dirname, "../src/data");
const readJson = (name: string) => JSON.parse(readFileSync(join(DATA_DIR, name), "utf8"));

describe("Worker data packing", () => {
  it("round-trips 5-decimal coordinates exactly", () => {
    const coords: [number, number][] = [
      [-74.17121, 40.5606],
      [-74.17117, 40.5603],
      [-73.99999, 40.00001],
      [0, 0],
    ];
    expect(decodePolyline(encodePolyline(coords))).toEqual(coords);
  });

  it("serves line geometry byte-identical to network-map-lines.json", () => {
    const full = readJson("network-map-lines.json");
    expect(networkMapLinesData).toEqual(full);
    expect(JSON.stringify(networkMapLinesData)).toBe(JSON.stringify(full));
  });

  it("bundles the map without build-only shape data and keeps everything else", () => {
    const full = readJson("gtfs-network-map.json");
    expect(networkMapData).toEqual(buildWorkerNetworkMap(full));
    expect(networkMapData).not.toHaveProperty("shapes");
    expect(networkMapData.routes).toEqual(full.routes);
    expect(networkMapData.stops).toEqual(full.stops);
  });
});
