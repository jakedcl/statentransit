import { describe, expect, it } from "vitest";
import {
  MAX_ROUTE_SNAP_METERS,
  pointerBearingFromRouteShape,
  projectPointToPolyline,
  segmentBearingDegrees,
  type RouteDirectionShapes,
} from "../client/lib/bus-route-bearing";

describe("projectPointToPolyline", () => {
  const northSouth: [number, number][] = [
    [40.6, -74.1],
    [40.61, -74.1],
    [40.62, -74.1],
  ];

  it("projects onto the nearest segment and reports distance", () => {
    const proj = projectPointToPolyline(40.605, -74.0995, northSouth);
    expect(proj).not.toBeNull();
    expect(proj!.segmentIndex).toBe(0);
    expect(proj!.distanceM).toBeLessThan(60);
    expect(proj!.distanceM).toBeGreaterThan(40);
  });

  it("returns segment tangent bearing along travel order", () => {
    expect(segmentBearingDegrees(northSouth[0], northSouth[1])).toBeCloseTo(
      0,
      0,
    );
  });
});

describe("pointerBearingFromRouteShape", () => {
  const shapes: RouteDirectionShapes = {
    SIMTEST: {
      "0": [
        [40.6, -74.1],
        [40.61, -74.1],
      ],
    },
  };

  it("snaps bearing when DirectionRef shape matches and within 80 m", () => {
    const bearing = pointerBearingFromRouteShape(
      40.605,
      -74.1,
      "SIMTEST",
      0,
      shapes,
    );
    expect(bearing).not.toBeNull();
    expect(bearing!).toBeCloseTo(0, 0);
  });

  it("hides pointer when DirectionRef is missing", () => {
    expect(
      pointerBearingFromRouteShape(40.605, -74.1, "SIMTEST", null, shapes),
    ).toBeNull();
  });

  it("hides pointer when snap distance exceeds threshold", () => {
    const bearing = pointerBearingFromRouteShape(
      40.605,
      -74.08,
      "SIMTEST",
      0,
      shapes,
    );
    expect(bearing).toBeNull();
    const proj = projectPointToPolyline(40.605, -74.08, shapes.SIMTEST["0"]);
    expect(proj!.distanceM).toBeGreaterThan(MAX_ROUTE_SNAP_METERS);
  });

  it("uses only the given direction shape, not the opposite", () => {
    const twoWay: RouteDirectionShapes = {
      SIMTEST: {
        "0": [
          [40.6, -74.1],
          [40.61, -74.1],
        ],
        "1": [
          [40.7, -74.1],
          [40.69, -74.1],
        ],
      },
    };
    const onDir0 = pointerBearingFromRouteShape(
      40.605,
      -74.1,
      "SIMTEST",
      0,
      twoWay,
    );
    const onDir1 = pointerBearingFromRouteShape(
      40.605,
      -74.1,
      "SIMTEST",
      1,
      twoWay,
    );
    expect(onDir0).toBeCloseTo(0, 0);
    expect(onDir1).toBeNull();
  });
});