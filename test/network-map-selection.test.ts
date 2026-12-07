import { describe, expect, it } from "vitest";
import { nextRouteForLineTap } from "../client/lib/network-map-selection";
import { directionShapesFromLines } from "../client/lib/bus-route-bearing";

describe("nextRouteForLineTap", () => {
  it("selects the first tapped route when nothing on the line is selected", () => {
    expect(nextRouteForLineTap(null, ["SIM1", "SIM2"])).toBe("SIM1");
    expect(nextRouteForLineTap("SIM30", ["SIM1", "SIM2"])).toBe("SIM1");
  });

  it("cycles through routes sharing a street, then clears", () => {
    expect(nextRouteForLineTap("SIM1", ["SIM1", "SIM2"])).toBe("SIM2");
    expect(nextRouteForLineTap("SIM2", ["SIM1", "SIM2"])).toBeNull();
  });

  it("clears when the selected line is tapped again", () => {
    expect(nextRouteForLineTap("SIM22", ["SIM22"])).toBeNull();
  });
});

describe("directionShapesFromLines", () => {
  it("keys [lat, lon] polylines by route and direction, joining gap runs", () => {
    const shapes = directionShapesFromLines({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { route: "SIM1", dir: 0 },
          geometry: { type: "LineString", coordinates: [[-74, 40.7], [-74.01, 40.71]] },
        },
        {
          type: "Feature",
          properties: { route: "SIM1", dir: 1 },
          geometry: {
            type: "MultiLineString",
            coordinates: [
              [[-74.2, 40.5], [-74.21, 40.51]],
              [[-74.22, 40.52], [-74.23, 40.53]],
            ],
          },
        },
      ],
    });
    expect(shapes.SIM1["0"]).toEqual([[40.7, -74], [40.71, -74.01]]);
    expect(shapes.SIM1["1"]).toHaveLength(4);
  });
});
