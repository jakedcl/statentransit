import { describe, expect, it } from "vitest";
import {
  borrowExpressXRouteShapes,
  enrichBestShapeByRouteDir,
  routeShortForShapeId,
} from "../scripts/gtfs-network-shapes.mjs";

describe("gtfs-network-shapes", () => {
  it("assigns shape_id prefix to the longest matching route short", () => {
    const shorts = ["SIM4", "SIM4C", "SIM4X"].sort();
    expect(routeShortForShapeId("SIM40411", shorts)).toBe("SIM4");
    expect(routeShortForShapeId("SIM4C0184", shorts)).toBe("SIM4C");
    expect(routeShortForShapeId("SIM4X0099", shorts)).toBe("SIM4X");
  });

  it("fills missing direction votes from shapes.txt prefixes", () => {
    const shapesById = new Map([
      ["SIM4X0111", [{ seq: 1 }, { seq: 2 }]],
      ["SIM4X0112", [{ seq: 1 }, { seq: 2 }, { seq: 3 }]],
    ]);
    const best = new Map();
    enrichBestShapeByRouteDir(best, shapesById, ["SIM4X"]);
    expect(best.get("SIM4X:0")?.shapeId).toBe("SIM4X0111");
    expect(best.get("SIM4X:1")?.shapeId).toBe("SIM4X0112");
  });

  it("borrows base express shapes for trailing-X routes with no trips", () => {
    const networkRoutes = {
      SIM4: {
        directions: [
          { directionId: 0, shapeRef: "a", stopIds: ["1"] },
          { directionId: 1, shapeRef: "b", stopIds: ["2"] },
        ],
      },
    };
    const borrowed = borrowExpressXRouteShapes(networkRoutes, ["SIM4", "SIM4X"]);
    expect(borrowed).toEqual(["SIM4X ← SIM4"]);
    expect(networkRoutes.SIM4X?.directions.map((d) => d.shapeRef)).toEqual(["a", "b"]);
    expect(networkRoutes.SIM4X?.directions[0].stopIds).toEqual([]);
  });
});