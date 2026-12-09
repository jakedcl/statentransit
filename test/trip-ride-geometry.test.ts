import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { directionShapesFromLines } from "../client/lib/bus-route-bearing";
import {
  MAX_RIDE_SEGMENT_METERS,
  distanceAlongPolyline,
  maxSegmentMeters,
  resolveDirectionPolyline,
  sliceShapeBetween,
  tripRideLineCoordinates,
} from "../client/lib/trip-ride-geometry";

const manhattanToSi: [number, number][] = Array.from({ length: 20 }, (_, i) => [
  40.73 - i * 0.006,
  -73.99 - i * 0.008,
]);

const linesJson = JSON.parse(
  readFileSync("src/data/network-map-lines.json", "utf8"),
) as { lines: GeoJSON.FeatureCollection };
const shapes = directionShapesFromLines(linesJson.lines);

function sim3cBoardAlight(): {
  board: { id: string; lat: number; lon: number };
  alight: { lat: number; lon: number };
} | null {
  const schedule = JSON.parse(readFileSync("src/data/gtfs-schedule.json", "utf8")) as {
    stops: Record<string, { name: string; lat: number; lon: number }>;
  };
  let board: { id: string; lat: number; lon: number } | null = null;
  let alight: { lat: number; lon: number } | null = null;
  for (const [id, s] of Object.entries(schedule.stops)) {
    const n = s.name.toUpperCase();
    if (n.includes("BROADWAY") && n.includes("E 13")) {
      board = { id, lat: s.lat, lon: s.lon };
    }
    if (n.includes("VICTORY") && n.includes("WESTCOTT")) {
      alight = { lat: s.lat, lon: s.lon };
    }
  }
  if (!board || !alight) return null;
  return { board, alight };
}

describe("trip ride geometry", () => {
  it("slices a shape between board and alight", () => {
    const board = manhattanToSi[1];
    const alight = manhattanToSi[3];
    const slice = sliceShapeBetween(manhattanToSi, board[0], board[1], alight[0], alight[1]);
    expect(slice.length).toBeGreaterThan(2);
    expect(maxSegmentMeters(slice)).toBeLessThanOrEqual(MAX_RIDE_SEGMENT_METERS);
  });

  it("orders distance along the polyline", () => {
    const d0 = distanceAlongPolyline(manhattanToSi[0][0], manhattanToSi[0][1], manhattanToSi);
    const d2 = distanceAlongPolyline(manhattanToSi[2][0], manhattanToSi[2][1], manhattanToSi);
    expect(d0).not.toBeNull();
    expect(d2).not.toBeNull();
    expect(d0!).toBeLessThan(d2!);
  });

  it("uses network shapes for overlay coordinates", () => {
    const line = tripRideLineCoordinates(
      {
        routeShortName: "SIM33C",
        directionId: 0,
        boardLat: 40.72,
        boardLon: -74.0,
        alightLat: 40.65,
        alightLon: -74.05,
        pathCoords: [],
        boardStopId: "b",
        alightStopId: "a",
        pathStopIds: [],
      },
      { SIM33C: { "0": manhattanToSi } },
    );
    expect(line.length).toBeGreaterThan(2);
    expect(maxSegmentMeters(line.map(([lon, lat]) => [lat, lon]))).toBeLessThanOrEqual(
      MAX_RIDE_SEGMENT_METERS,
    );
  });

  it("never returns a board–alight chord when shapes are missing", () => {
    const line = tripRideLineCoordinates(
      {
        routeShortName: "UNKNOWN",
        directionId: 0,
        boardLat: 40.73,
        boardLon: -73.99,
        alightLat: 40.61,
        alightLon: -74.15,
        pathCoords: [{ lat: 40.73, lon: -73.99, name: "A" }, { lat: 40.61, lon: -74.15, name: "B" }],
        boardStopId: "b",
        alightStopId: "a",
        pathStopIds: ["b", "a"],
      },
      undefined,
    );
    expect(line).toEqual([]);
  });

  it("SIM3C Broadway/E 13 St to Victory/Westcott uses many vertices without long chords", () => {
    const pair = sim3cBoardAlight();
    expect(pair).not.toBeNull();
    const { board, alight } = pair!;
    const poly = resolveDirectionPolyline(shapes, "SIM3C", 0);
    expect(poly).not.toBeNull();
    expect(poly!.length).toBeGreaterThan(50);
    const slice = sliceShapeBetween(
      poly!,
      board.lat,
      board.lon,
      alight.lat,
      alight.lon,
    );
    expect(slice.length).toBeGreaterThan(30);
    expect(maxSegmentMeters(slice)).toBeLessThanOrEqual(MAX_RIDE_SEGMENT_METERS);
    const line = tripRideLineCoordinates(
      {
        routeShortName: "SIM3C",
        directionId: 0,
        boardLat: board.lat,
        boardLon: board.lon,
        alightLat: alight.lat,
        alightLon: alight.lon,
        pathCoords: [],
        boardStopId: board.id,
        alightStopId: "x",
        pathStopIds: [],
      },
      shapes,
    );
    expect(line.length).toBeGreaterThan(30);
    for (let i = 1; i < line.length; i++) {
      const d = maxSegmentMeters([
        [line[i - 1][1], line[i - 1][0]],
        [line[i][1], line[i][0]],
      ]);
      expect(d).toBeLessThanOrEqual(MAX_RIDE_SEGMENT_METERS);
    }
  });
});