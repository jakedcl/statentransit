import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { directionShapesFromLines } from "../client/lib/bus-route-bearing";
import {
  MAX_FERRY_SEGMENT_METERS,
  MAX_RIDE_SEGMENT_METERS,
  distanceAlongPolyline,
  ferryRideLineCoordinates,
  maxSegmentMeters,
  resolveDirectionPolyline,
  sliceShapeBetween,
  tripRideLineCoordinates,
} from "../client/lib/trip-ride-geometry";
import type { GtfsGeoBundle } from "../client/lib/types";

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

describe("ferry ride geometry", () => {
  const geo = JSON.parse(readFileSync("src/data/gtfs-geo-static.json", "utf8")) as GtfsGeoBundle;

  it("follows the SI Ferry boat route between the terminals", () => {
    const line = ferryRideLineCoordinates(
      "SIF",
      { lat: 40.644169, lon: -74.072201, stopId: "sif:stgeorge" },
      { lat: 40.70136, lon: -74.012666 },
      geo,
    );
    expect(line.length).toBeGreaterThan(2);
    expect(maxSegmentMeters(line.map(([lon, lat]) => [lat, lon]))).toBeLessThanOrEqual(
      MAX_FERRY_SEGMENT_METERS,
    );
    expect(line[0][1]).toBeLessThan(line[line.length - 1][1]);
  });

  it("follows the East River ferry between Wall St and Williamsburg", () => {
    const line = ferryRideLineCoordinates(
      "ER",
      { lat: 40.7032, lon: -74.011, stopId: "nycf:1" },
      { lat: 40.708743, lon: -73.970224 },
      geo,
    );
    expect(line.length).toBeGreaterThan(2);
    const lons = line.map(([lon]) => lon);
    expect(Math.min(...lons)).toBeLessThan(-74.0);
    expect(Math.max(...lons)).toBeGreaterThan(-73.98);
  });

  it("falls back to a terminal-to-terminal line when the geo bundle has no ferry shape", () => {
    const line = ferryRideLineCoordinates(
      "SIF",
      { lat: 40.6437, lon: -74.0736, stopId: "sif:1" },
      { lat: 40.7012, lon: -74.0132 },
      null,
    );
    expect(line).toEqual([
      [-74.0736, 40.6437],
      [-74.0132, 40.7012],
    ]);
  });
});
