import { describe, expect, it } from "vitest";
import {
  distanceAlongPolyline,
  sliceShapeBetween,
  tripRideLineCoordinates,
} from "../client/lib/trip-ride-geometry";

const manhattanToSi: [number, number][] = [
  [40.73, -73.99],
  [40.72, -74.0],
  [40.71, -74.01],
  [40.65, -74.05],
  [40.61, -74.15],
];

describe("trip ride geometry", () => {
  it("slices a shape between board and alight", () => {
    const board = manhattanToSi[1];
    const alight = manhattanToSi[3];
    const slice = sliceShapeBetween(manhattanToSi, board[0], board[1], alight[0], alight[1]);
    expect(slice.length).toBeGreaterThan(2);
    expect(slice[0]).toEqual(board);
    expect(slice.at(-1)).toEqual(alight);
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
      },
      { SIM33C: { "0": manhattanToSi } },
    );
    expect(line.length).toBeGreaterThan(2);
    expect(line[0][0]).toBeCloseTo(-74.0, 2);
  });
});