import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { countParkChordSegments } from "../scripts/map-parks.mjs";
import {
  dedupeConsecutiveCoords,
  densifyAlongPolyline,
  roundCoord5,
} from "../scripts/shape-geometry.mjs";

const DATA = join(import.meta.dirname, "../src/data");

describe("park-aware shape geometry", () => {
  it("densifyAlongPolyline stays on the matched polyline (no extra chords)", () => {
    const map = JSON.parse(
      readFileSync(join(DATA, "gtfs-network-map.json"), "utf8"),
    ) as { shapes: Record<string, [number, number][]> };
    const shape = map.shapes.fbbdf02946;
    const along = dedupeConsecutiveCoords(
      densifyAlongPolyline(shape.slice(0, 80), 12).map((c) => [
        roundCoord5(c[0]),
        roundCoord5(c[1]),
      ]),
    );
    expect(countParkChordSegments(along)).toBe(0);
  });

  it("matched SIM4 direction 1 shape has no park chords after build", () => {
    const map = JSON.parse(
      readFileSync(join(DATA, "gtfs-network-map.json"), "utf8"),
    ) as { shapes: Record<string, [number, number][]> };
    const shape = map.shapes.fbbdf02946;
    expect(shape?.length).toBeGreaterThan(10);
    expect(countParkChordSegments(shape)).toBe(0);
  });
});