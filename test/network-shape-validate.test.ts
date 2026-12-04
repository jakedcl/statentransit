import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_DEVIATION_M,
  MAX_SEGMENT_M,
  densifyPolyline,
  maxSegmentMeters,
  validateShapeCoords,
} from "../scripts/shape-geometry.mjs";
import { validateNetworkMapShapes } from "../scripts/validate-network-shapes.mjs";

const NETWORK_MAP_PATH = join(
  import.meta.dirname,
  "../src/data/gtfs-network-map.json",
);

describe("shape geometry helpers", () => {
  it("densifyPolyline caps segment length", () => {
    const sparse: [number, number][] = [
      [40.7, -74.0],
      [40.75, -74.05],
    ];
    const dense = densifyPolyline(sparse, 150);
    expect(dense.length).toBeGreaterThan(2);
    expect(maxSegmentMeters(dense)).toBeLessThanOrEqual(150 + 5);
  });

  it("validateShapeCoords fails on long chords", () => {
    const raw: [number, number][] = [
      [40.7, -74.0],
      [40.7005, -74.001],
      [40.701, -74.002],
    ];
    const bad: [number, number][] = [
      [40.7, -74.0],
      [40.75, -74.05],
    ];
    const v = validateShapeCoords(bad, raw);
    expect(v.ok).toBe(false);
    expect(v.maxSegmentM).toBeGreaterThan(MAX_SEGMENT_M);
    expect(v.maxDeviationM).toBeGreaterThan(MAX_DEVIATION_M);
  });
});

describe("committed gtfs-network-map.json shapes", () => {
  it("every route direction passes segment and deviation limits", () => {
    const networkMap = JSON.parse(readFileSync(NETWORK_MAP_PATH, "utf8"));
    const { perRoute, failures, total } = validateNetworkMapShapes(networkMap);
    expect(total).toBeGreaterThan(0);
    if (failures > 0) {
      const lines = perRoute
        .filter((r) => !r.ok)
        .map(
          (r) =>
            `${r.route} dir=${r.directionId} seg=${r.maxSegmentM.toFixed(0)}m dev=${r.maxDeviationM.toFixed(0)}m`,
        );
      expect.fail(`${failures}/${total} failed:\n${lines.join("\n")}`);
    }
  });
});