import { describe, expect, it } from "vitest";
import { withRouteDropOffs } from "../client/lib/map-travel-direction";
import { routeStopSections } from "../client/lib/route-stop-sections";
import type { NetworkMapData } from "../client/lib/types";

const SI = { lat: 40.58, lon: -74.15 };
const CITY = { lat: 40.71, lon: -74.01 };
const stops = {
  city: { name: "Broadway", ...CITY },
  both: { name: "Transfer", ...SI },
  bridge: { name: "Gowanus Exp", lat: 40.65, lon: -74.01 },
  home: { name: "Richmond Av", ...SI },
  home2: { name: "Hylan Blvd", ...SI },
};
const geo = {
  stops,
  routeDirectionPatterns: {
    SIM4: {
      "0": [{ patternId: "a", stopIds: ["home2", "city"] }],
      "1": [{ patternId: "b", stopIds: ["city", "bridge", "both", "home"] }],
    },
  },
  routeDirectionBoardStops: { SIM4: { "0": ["home2"], "1": ["city", "both"] } },
  routeDirectionAlightStops: { SIM4: { "0": ["city"], "1": ["both", "home"] } },
};

describe("routeStopSections", () => {
  const direction = {
    directionId: 1,
    directionLabel: "To Staten Island",
    stops: ["city", "bridge", "both", "home"].map((id) => ({
      stopId: id, dropOffOnly: false, ...stops[id as keyof typeof stops],
    })),
  };

  it("splits a trip home into Manhattan pickups and Staten Island drop-offs", () => {
    expect(routeStopSections(direction, "SIM4", geo)).toEqual({
      pickup: [0], passing: [1], dropoff: [2, 3],
    });
  });

  it("leaves the list whole until the stop data is loaded", () => {
    expect(routeStopSections(direction, "SIM4", undefined)).toBeNull();
  });
});

describe("withRouteDropOffs", () => {
  const map = {
    builtAt: "x",
    shapes: {},
    stops: Object.fromEntries(Object.entries(stops).map(([id, s]) => [id, [s.name, s.lat, s.lon]])),
    routes: {
      SIM4: {
        directions: [
          { directionId: 0, shapeRef: "a", stopIds: ["home2", "city"] },
          { directionId: 1, shapeRef: "b", stopIds: ["city", "bridge", "both", "home"] },
        ],
      },
    },
  } as unknown as NetworkMapData;
  const boardable: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [{
      type: "Feature",
      properties: { key: "city", dropOff: 0, routes: ["SIM4"] },
      geometry: { type: "Point", coordinates: [CITY.lon, CITY.lat] },
    }],
  };
  const drawn = (filter: "to_staten_island" | "to_manhattan") =>
    withRouteDropOffs(boardable, map, geo, "SIM4", filter).features.map((f) => [
      f.properties?.key, f.properties?.dropOff,
    ]);

  it("adds the line's drop-offs for the direction shown, and no highway points", () => {
    expect(drawn("to_staten_island")).toEqual([["city", 0], ["home", 1]]);
  });

  it("marks a stop as drop-off when the line only drops off there", () => {
    expect(drawn("to_manhattan")).toEqual([["city", 1]]);
  });

  it("leaves both ways boarding-only", () => {
    expect(
      withRouteDropOffs(boardable, map, geo, "SIM4", "all").features.map((f) => [
        f.properties?.key,
        f.properties?.dropOff,
      ]),
    ).toEqual([["city", 0]]);
  });
});
