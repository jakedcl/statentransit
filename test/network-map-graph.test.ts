import { describe, expect, it } from "vitest";
import {
  collectMultiRouteGraph,
  edgeKey,
  parseEdgeKey,
  roundCoordShared,
} from "../scripts/network-map-graph.mjs";

const r = (n: number) => Math.round(n * 1e4) / 1e4;

describe("network-map-graph", () => {
  it("detects bidirectional overlap metadata", () => {
    const shapeA = [
      [40.6, -74.1],
      [40.61, -74.09],
    ];
    const shapeB = [
      [40.61, -74.09],
      [40.6, -74.1],
    ];
    const shapes = { a: shapeA, b: shapeB };
    const routes = {
      SIM3: { directions: [{ directionId: 0, shapeRef: "a", stopIds: [] }] },
      SIM3C: { directions: [{ directionId: 0, shapeRef: "b", stopIds: [] }] },
    };
    const { multiEdges, multiEdgeDirs } = collectMultiRouteGraph(
      shapes,
      routes,
      r,
    );
    expect(multiEdges).toHaveLength(1);
    const key = multiEdges[0][0];
    expect(multiEdgeDirs[key]?.SIM3).toBe(1);
    expect(multiEdgeDirs[key]?.SIM3C).toBe(-1);
    const ends = parseEdgeKey(key);
    expect(ends).not.toBeNull();
    expect(edgeKey(shapeA[0], shapeA[1], roundCoordShared)).toBe(key);
  });
});